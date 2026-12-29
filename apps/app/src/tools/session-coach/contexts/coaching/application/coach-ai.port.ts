/** Lý do một lần gọi AI không có kết quả; chỉ là mã. `recipient_changed`: AI của app không còn là nơi admin đã đồng ý, nên không gửi gì. */
export type CoachAiFailure =
  | "recipient_changed"
  | "not_configured"
  /** Nội dung dài hơn trần của nơi nhận; không gửi gì. */
  | "too_long"
  | "timeout"
  | "aborted"
  | "bad_output"
  | "output_limit"
  | "key_rejected"
  | "access_denied"
  | "rate_limited"
  | "unreachable"
  | "failed";

export interface CoachAiRequest {
  readonly systemPrompt: string;
  /** Nội dung không tin cậy: đi qua đường dữ liệu, không bao giờ vào dòng lệnh hay log. */
  readonly content: string;
  readonly outputSchema: object;
}

export type CoachAiResult =
  | { readonly ok: true; readonly output: unknown; readonly inputTokens: number | null; readonly outputTokens: number | null }
  | { readonly ok: false; readonly reason: CoachAiFailure };

/**
 * AI đang cấu hình của app (203, ADR-0082): một lần gọi, không tool, không nhiều lượt, không tự gọi lại, không đổi sang nơi khác. `recipient`: dấu của
 * nơi nhận admin đã đồng ý; mỗi lần gọi kiểm lại ngay trước khi gửi. Không ném lỗi cho ca dự kiến.
 */
export interface CoachAi {
  call(request: CoachAiRequest, o: { readonly recipient: string; readonly signal: AbortSignal }): Promise<CoachAiResult>;
}
