/**
 * 066: `timeout` | `bad_output` | `process_failed` | `aborted` | `credential_unsupported`.
 * 069 (provider gọi gateway): `key_rejected` (401), `access_denied` (403, model không được phép với key),
 * `rate_limited` (429 và dấu hiệu hết hạn mức), `unreachable` (không có HTTP response).
 */
export type AiCallFailureReason =
  | "timeout"
  | "bad_output"
  | "process_failed"
  | "aborted"
  | "credential_unsupported"
  | "key_rejected"
  | "access_denied"
  | "rate_limited"
  | "unreachable";

/**
 * Lỗi của một lần gọi AI. `diagnostic` (vd. đuôi stderr) chỉ để ghi log local, không hiển thị UI.
 * Thông báo không bao giờ chứa nội dung, system prompt, token hay base URL.
 */
export class AiCallFailure extends Error {
  readonly hasCustomMessage: boolean;
  constructor(
    readonly reason: AiCallFailureReason,
    message?: string,
    readonly diagnostic: string = "",
    /** 121: lần gọi dừng vì chạm trần output token (chỉ `anthropic-api`, `reason` vẫn `bad_output`). */
    readonly outputLimitReached: boolean = false,
    /** 176: số giây gateway bảo chờ (`Retry-After` của 429, 503, 529; chỉ `anthropic-api`); `null` = không báo. Provider không tự gọi lại. */
    readonly retryAfterSec: number | null = null,
  ) {
    super(message ?? reason);
    this.name = "AiCallFailure";
    this.hasCustomMessage = message !== undefined;
  }
}

export const CREDENTIAL_UNSUPPORTED_MESSAGE = "Provider này không hỗ trợ credential theo lần gọi";
