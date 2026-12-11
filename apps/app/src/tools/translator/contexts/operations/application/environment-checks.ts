import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import { GitHubFailure, type GitHubGateway } from "../../../shared/ports/github-gateway.port.ts";
import type { ClaudeCliCheck, EnvironmentReport, EnvironmentState, GitHubCheck } from "../domain/environment-report.ts";
import type { ClaudeCliProbe } from "./claude-cli-probe.port.ts";

export interface EnvironmentChecksOptions {
  readonly github: Pick<GitHubGateway, "checkAccess">;
  readonly claude: ClaudeCliProbe;
  readonly clock: Clock;
  /** Timeout riêng từng mục (mặc định 25 s / 40 s: lớn hơn timeout của adapter, chỉ là lưới an toàn). */
  readonly timeoutMs?: { readonly github?: number; readonly claude?: number };
}

const DEFAULT_GITHUB_TIMEOUT_MS = 25_000;
const DEFAULT_CLAUDE_TIMEOUT_MS = 40_000;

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
 * Kiểm môi trường (009, ADR-0019): `gh` + Claude CLI song song. Một lần chạy tại một thời điểm (lời gọi chồng nhận cùng promise),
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
    const { github, claude, clock, timeoutMs } = this.options;
    const [gh, cli] = await Promise.all([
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
    ]);
    // Mục AI (072) thêm ở bước application: tạm thời luôn `claude-cli`.
    return { checkedAt: clock.now().toISOString(), github: gh, claudeCli: cli, ai: { provider: "claude-cli" } };
  }
}
