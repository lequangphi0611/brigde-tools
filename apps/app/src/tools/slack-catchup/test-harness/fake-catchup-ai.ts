/** Lý do lỗi mà harness xếp cho AI giả (176f): tập con của `AiCallFailureReason`; composition root đổi thành `AiCallFailure`. */
export const CATCHUP_AI_FAIL_REASONS = ["timeout", "key_rejected", "access_denied", "rate_limited", "unreachable", "bad_output", "process_failed"] as const;

export interface CatchupAiFailureStep {
  readonly reason: (typeof CATCHUP_AI_FAIL_REASONS)[number];
  readonly retryAfterSec?: number | undefined;
}

/** `ok` = trả lời như thường; `aborted` = lần gọi bị cắt lúc đang treo; còn lại là lỗi đã xếp. */
export type CatchupAiGate = "ok" | "aborted" | { readonly fail: CatchupAiFailureStep };

/**
 * Điều khiển AI giả của Slack Catchup (176f): treo, làm lỗi, đếm lời gọi tới provider. Không import `@app/ai-core`: composition root hỏi
 * `next` trước mỗi lần gọi provider giả. Chỉ giữ số đếm và cách gọi của người đọc trong bộ nhớ, không giữ nội dung.
 */
export class FakeCatchupAiControl {
  private queue: CatchupAiFailureStep[] = [];
  private calls = 0;
  private callNames: string[] | null = null;
  private held = false;
  private waiting = new Set<() => void>();

  /** Treo mọi lần gọi kế tiếp (không có lỗi xếp sẵn) tới `release` hoặc tới khi `signal` của lần gọi bị huỷ. */
  hold(): void {
    this.held = true;
  }

  release(): void {
    this.held = false;
    for (const resume of [...this.waiting]) resume();
  }

  /** Thêm vào hàng lỗi: mỗi lần gọi kế tiếp lấy một, kể cả khi đang treo. */
  fail(...failures: readonly CatchupAiFailureStep[]): void {
    this.queue.push(...failures);
  }

  stats(): { readonly calls: number; readonly callNames: readonly string[] | null } {
    return { calls: this.calls, callNames: this.callNames };
  }

  async next(content: string, signal: AbortSignal | undefined): Promise<CatchupAiGate> {
    if (signal?.aborted) return "aborted";
    this.calls += 1;
    this.callNames = callNamesOf(content) ?? this.callNames;
    const failure = this.queue.shift();
    if (failure !== undefined) return { fail: failure };
    if (this.held) {
      await new Promise<void>((resolve) => {
        const resume = (): void => {
          this.waiting.delete(resume);
          signal?.removeEventListener("abort", resume);
          resolve();
        };
        this.waiting.add(resume);
        signal?.addEventListener("abort", resume, { once: true });
      });
    }
    return signal?.aborted ? "aborted" : "ok";
  }

  reset(): void {
    this.release();
    this.queue = [];
    this.calls = 0;
    this.callNames = null;
  }
}

/** `reader.callNames` của nội dung bước tóm; bước gộp không có `reader` → `null`. */
function callNamesOf(content: string): string[] | null {
  try {
    const names = (JSON.parse(content) as { reader?: { callNames?: unknown } }).reader?.callNames;
    return Array.isArray(names) ? names.filter((n): n is string => typeof n === "string") : null;
  } catch {
    return null;
  }
}
