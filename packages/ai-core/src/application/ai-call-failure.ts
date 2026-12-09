export type AiCallFailureReason = "timeout" | "bad_output" | "process_failed" | "aborted" | "credential_unsupported";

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
  ) {
    super(message ?? reason);
    this.name = "AiCallFailure";
    this.hasCustomMessage = message !== undefined;
  }
}

export const CREDENTIAL_UNSUPPORTED_MESSAGE = "Provider này không hỗ trợ credential theo lần gọi";
