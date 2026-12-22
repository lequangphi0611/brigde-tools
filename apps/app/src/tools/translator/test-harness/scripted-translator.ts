import { TranslationFailure, type TranslationFailureReason, type TranslationRequest, type TranslationResult, type Translator } from "@app/core-translate";

/**
 * Decorator cho test/e2e (006): ném `TranslationFailure(reason)` cho `count` lần gọi kế tiếp rồi chuyển cho translator bên trong.
 * Không sửa `FakeTranslator` của core-translate.
 */
export class ScriptedTranslator implements Translator {
  private remaining = 0;
  private reason: TranslationFailureReason = "process_failed";
  private detail: string | undefined = undefined;

  constructor(private readonly inner: Translator) {}

  /**
   * `detail` (116, D-9): lý do AI giữ ở `TranslationFailure.detail` như `AiTranslator` gộp lỗi gateway vào `process_failed`
   * (vd. `key_rejected`, `access_denied`, `rate_limited`); vắng = không detail (như trước 116).
   */
  failNext(count: number, reason: TranslationFailureReason, detail?: string): void {
    this.remaining = count;
    this.reason = reason;
    this.detail = detail;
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

  private outputs = new Map<string, string>();

  /**
   * Bản dịch cố định (010): đoạn có text nguồn khớp đúng một khoá trả bản đã nạp; đoạn khác chuyển cho translator bên trong.
   * Thay thế toàn bộ map đã nạp trước đó. `reset()` xoá.
   */
  setOutputs(outputs: Readonly<Record<string, string>>): void {
    this.outputs = new Map(Object.entries(outputs));
  }

  reset(): void {
    this.remaining = 0;
    this.detail = undefined;
    this.outputs = new Map();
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
      throw new TranslationFailure(this.reason, undefined, this.detail);
    }
    if (this.outputs.size === 0) return this.inner.translate(request);
    const rest = request.segments.filter((seg) => !this.outputs.has(seg.text));
    const innerResult = rest.length === 0 ? { segments: [], model: null } : await this.inner.translate({ ...request, segments: rest });
    const translated = new Map(innerResult.segments.map((seg) => [seg.id, seg.text] as const));
    return {
      segments: request.segments.map((seg) => ({ id: seg.id, text: this.outputs.get(seg.text) ?? translated.get(seg.id) ?? seg.text })),
      model: innerResult.model,
    };
  }
}
