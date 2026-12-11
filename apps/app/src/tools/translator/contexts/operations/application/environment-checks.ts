import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import { GitHubFailure, type GitHubGateway } from "../../../shared/ports/github-gateway.port.ts";
import type { AiProviderCheck, AiProviderName, ClaudeCliCheck, EnvironmentReport, EnvironmentState, GitHubCheck } from "../domain/environment-report.ts";
import type { AiProviderProbe } from "./ai-provider-probe.port.ts";
import type { ClaudeCliProbe } from "./claude-cli-probe.port.ts";

export interface EnvironmentChecksOptions {
  readonly github: Pick<GitHubGateway, "checkAccess">;
  readonly claude: ClaudeCliProbe;
  /** (072) Kiểm provider AI đang chọn (`anthropic-api` → gọi thử LiteLLM). */
  readonly ai: AiProviderProbe;
  readonly clock: Clock;
  /** Timeout riêng từng mục (mặc định 25 s / 40 s / 25 s: lớn hơn timeout của adapter, chỉ là lưới an toàn; AI: 15 s của 068). */
  readonly timeoutMs?: { readonly github?: number; readonly claude?: number; readonly ai?: number };
}

const DEFAULT_GITHUB_TIMEOUT_MS = 25_000;
const DEFAULT_CLAUDE_TIMEOUT_MS = 40_000;
const DEFAULT_AI_TIMEOUT_MS = 25_000;

/** Mục AI quá giờ hay ném bất ngờ: đọc lại provider; `anthropic-api` → lỗi mạng (`timeout` hoặc `network`). */
function aiFallback(ai: AiProviderProbe, timedOut: boolean): AiProviderCheck {
  let provider: AiProviderName;
  try {
    provider = ai.selected();
  } catch {
    provider = "claude-cli";
  }
  return provider === "anthropic-api"
    ? { provider, api: { status: "fail", result: "unreachable", network: timedOut ? "timeout" : "network" } }
    : { provider };
}

/** Chạy `work` với timeout; quá giờ hoặc ném lỗi → `onFail(timedOut)`. Không bao giờ reject. */
async function guarded<T>(work: () => Promise<T>, ms: number, onFail: (timedOut: boolean) => T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(onFail(true)), ms);
  });
  try {
    return await Promise.race([Promise.resolve().then(work).catch(() => onFail(false)), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Kiểm môi trường (009, ADR-0019): `gh` + Claude CLI + (072) provider AI song song. Một lần chạy tại một thời điểm (lời gọi chồng nhận cùng promise),
 * kết quả cuối giữ trong bộ nhớ. `run()` không bao giờ reject. Không in log: người gọi in `[check]`.
 */
export class EnvironmentChecks {
  private inFlight: Promise<EnvironmentReport> | null = null;
  private last: EnvironmentReport | null = null;
  private epoch = 0;

  constructor(private readonly options: EnvironmentChecksOptions) {}

  run(): Promise<EnvironmentReport> {
    if (this.inFlight) return this.inFlight;
    const epoch = this.epoch;
    const p: Promise<EnvironmentReport> = this.execute()
      .then((report) => {
        if (epoch === this.epoch) this.last = report;
        return report;
      })
      .finally(() => {
        // Kể cả khi reject bất ngờ cũng không kẹt ở `checking`.
        if (epoch === this.epoch && this.inFlight === p) this.inFlight = null;
      });
    this.inFlight = p;
    return p;
  }

  current(): EnvironmentState {
    if (this.inFlight) return { state: "checking", last: this.last };
    return this.last ? { state: "done", last: this.last } : { state: "never", last: null };
  }

  /** Về `never` (harness `/reset`); kết quả của lần kiểm đang chạy (nếu có) bị bỏ. */
  reset(): void {
    this.epoch++;
    this.last = null;
    this.inFlight = null;
  }

  private async execute(): Promise<EnvironmentReport> {
    const { github, claude, ai, clock, timeoutMs } = this.options;
    const [gh, cli, aiCheck] = await Promise.all([
      guarded<GitHubCheck>(
        async () => {
          try {
            return { status: "ok", login: (await github.checkAccess()).login };
          } catch (e) {
            if (e instanceof GitHubFailure) return { status: "fail", reason: e.reason };
            throw e;
          }
        },
        timeoutMs?.github ?? DEFAULT_GITHUB_TIMEOUT_MS,
        (timedOut) => ({ status: "fail", reason: timedOut ? "timeout" : "process_failed" }),
      ).catch((): GitHubCheck => ({ status: "fail", reason: "process_failed" })),
      guarded<ClaudeCliCheck>(
        () => claude.check(),
        timeoutMs?.claude ?? DEFAULT_CLAUDE_TIMEOUT_MS,
        (timedOut) => ({ status: "not_runnable", reason: timedOut ? "timeout" : "process_failed" }),
      ),
      guarded<AiProviderCheck>(() => ai.check(), timeoutMs?.ai ?? DEFAULT_AI_TIMEOUT_MS, (timedOut) => aiFallback(ai, timedOut)),
    ]);
    return { checkedAt: clock.now().toISOString(), github: gh, claudeCli: cli, ai: aiCheck };
  }
}
