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

  reset(): void {
    this.remaining = 0;
  }

  async translate(request: TranslationRequest): Promise<TranslationResult> {
    if (this.remaining > 0) {
      this.remaining--;
      throw new TranslationFailure(this.reason);
    }
    return this.inner.translate(request);
  }
}
