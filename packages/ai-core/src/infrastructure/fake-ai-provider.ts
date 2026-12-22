import { AiCallFailure, CREDENTIAL_UNSUPPORTED_MESSAGE } from "../application/ai-call-failure.ts";
import type { AiCallOptions, AiCallRequest, AiCallResult, AiProvider, AiUsage } from "../application/ai-provider.port.ts";

/** Một bước kịch bản: trả kết quả, ném lỗi định sẵn, hoặc treo tới khi abort/hết `timeoutMs`. */
export type FakeAiStep = { output: unknown; model?: string | null; usage?: AiUsage } | AiCallFailure | "hang";
export type FakeAiScript = FakeAiStep[] | ((request: AiCallRequest, callIndex: number) => FakeAiStep);

export interface FakeAiProviderOptions {
  id?: string;
  script?: FakeAiScript;
  /** Mặc định `false`, như claude-cli. */
  acceptsCredential?: boolean;
}

/** Provider giả cho test: không gọi gì ngoài bộ nhớ. Ghi lại mọi request đã nhận (kể cả credential, chỉ trong bộ nhớ test). */
export class FakeAiProvider implements AiProvider {
  readonly id: string;
  readonly requests: AiCallRequest[] = [];
  private readonly queue: FakeAiStep[] | undefined;
  private readonly fn: ((request: AiCallRequest, callIndex: number) => FakeAiStep) | undefined;
  private readonly acceptsCredential: boolean;

  constructor(options: FakeAiProviderOptions = {}) {
    this.id = options.id ?? "fake";
    this.acceptsCredential = options.acceptsCredential ?? false;
    const script = options.script ?? [];
    if (typeof script === "function") this.fn = script;
    else this.queue = [...script];
  }

  async call(request: AiCallRequest, options: AiCallOptions = {}): Promise<AiCallResult> {
    const { signal } = options;
    if (signal?.aborted) throw new AiCallFailure("aborted");
    if (request.credential && !this.acceptsCredential) throw new AiCallFailure("credential_unsupported", CREDENTIAL_UNSUPPORTED_MESSAGE);
    const index = this.requests.length;
    this.requests.push(request);
    const step = this.fn ? this.fn(request, index) : this.queue?.shift();
    if (step === undefined) throw new Error("FakeAiProvider: hết kịch bản");
    if (step instanceof AiCallFailure) throw step;
    if (step === "hang") return hang(request.timeoutMs, signal);
    const result: AiCallResult = { output: step.output, model: step.model === undefined ? "fake-model" : step.model };
    if (step.usage) result.usage = step.usage;
    return result;
  }
}

function hang(timeoutMs: number | undefined, signal: AbortSignal | undefined): Promise<never> {
  return new Promise((_, reject) => {
    const timer = timeoutMs === undefined ? undefined : setTimeout(() => done(new AiCallFailure("timeout")), timeoutMs);
    const onAbort = () => done(new AiCallFailure("aborted"));
    const done = (e: AiCallFailure) => {
      if (timer) clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(e);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
