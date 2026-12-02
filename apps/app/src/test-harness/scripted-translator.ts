import { TranslationFailure, type TranslationFailureReason, type TranslationRequest, type TranslationResult, type Translator } from "@app/core-translate";

/**
 * Decorator cho test/e2e (006): ném `TranslationFailure(reason)` cho `count` lần gọi kế tiếp rồi chuyển cho translator bên trong.
 * Không sửa `FakeTranslator` của core-translate.
 */
export class ScriptedTranslator implements Translator {
  private remaining = 0;
  private reason: TranslationFailureReason = "process_failed";

  constructor(private readonly inner: Translator) {}

  failNext(count: number, reason: TranslationFailureReason): void {
    this.remaining = count;
    this.reason = reason;
  }

  /** Số lỗi đã nạp mà chưa dùng. */
  get pendingFailures(): number {
    return this.remaining;
  }

  private holding = false;
  private waiters: Array<() => void> = [];

  /** Các lần `translate` kế tiếp treo tới khi `release()`. */
  hold(): void {
    this.holding = true;
  }

  /** Thả mọi lần gọi đang treo và tắt hold. */
  release(): void {
    this.holding = false;
    const w = this.waiters;
    this.waiters = [];
    for (const f of w) f();
  }

  reset(): void {
    this.remaining = 0;
    this.release();
  }

  /**
   * `options.signal` (006b, ADR-0020): lần gọi đang giữ (hold) bị abort thì reject ngay mà không cần `release()`;
   * signal đã abort trước khi gọi thì reject luôn. Tham số tuỳ chọn, tương thích `Translator` hiện tại.
   */
  async translate(request: TranslationRequest, options?: { signal?: AbortSignal }): Promise<TranslationResult> {
    const signal = options?.signal;
    const aborted = () => Object.assign(new Error("aborted"), { name: "AbortError" });
    if (signal?.aborted) throw aborted();
    if (this.holding) {
      await new Promise<void>((resolve, reject) => {
        const onAbort = () => {
          this.waiters = this.waiters.filter((w) => w !== done);
          reject(aborted());
        };
        const done = () => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        };
        this.waiters.push(done);
        signal?.addEventListener("abort", onAbort, { once: true });
      });
    }
    if (this.remaining > 0) {
      this.remaining--;
      throw new TranslationFailure(this.reason);
    }
    return this.inner.translate(request);
  }
}
