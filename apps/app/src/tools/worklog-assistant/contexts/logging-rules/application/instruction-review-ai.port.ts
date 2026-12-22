/**
 * Lý do key AI cá nhân chưa dùng được (073 D-5): web hiện Notice + nút tới trang Key AI (`key_*`, (115) `shared_key_off`: admin tắt key chung
 * cho Worklog Assistant) hoặc báo admin (`base_url_*`).
 */
export type InstructionReviewCredentialReason = "key_not_set" | "key_needs_reentry" | "base_url_not_set" | "base_url_needs_reentry" | "shared_key_off";

/** Lỗi của một lần gọi AI xem lại instruction (098 D-4). `failed` gộp lỗi tiến trình/không rõ (`process_failed`, `credential_unsupported`). */
export type InstructionReviewAiFailure =
  | InstructionReviewCredentialReason
  | "timeout"
  | "key_rejected"
  | "access_denied"
  | "rate_limited"
  | "unreachable"
  | "bad_output"
  | "failed"
  | "aborted";

export interface InstructionReviewAiRequest {
  readonly systemPrompt: string;
  /** Dữ liệu không tin cậy (instruction, bảng ánh xạ): adapter không bao giờ đưa vào log hay thông báo lỗi. */
  readonly content: string;
  readonly outputSchema: object;
}

/** (114, ADR-0052) Nguồn key của lần gọi: `user` = key AI cá nhân, `app` = key chung (key của app). Chỉ để ghi log, không ra HTTP. */
export type AiKeySource = "user" | "app";

/**
 * `output` đã parse JSON nhưng CHƯA kiểm schema (bên gọi kiểm bằng `parseInstructionReviewOutput`). (114) `keySource` có khi lần gọi đã tới
 * provider (thành công, hoặc lỗi gọi); lỗi thiếu key/base URL không có.
 */
export type InstructionReviewAiCall =
  | { readonly ok: true; readonly output: unknown; readonly model: string | null; readonly keySource: AiKeySource }
  | { readonly ok: false; readonly reason: InstructionReviewAiFailure; readonly keySource?: AiKeySource };

/**
 * Gọi AI xem lại instruction bằng key AI cá nhân của người bấm, (114, ADR-0052) hoặc key chung khi họ chưa có key riêng (098 D-4, ADR-0046). Logging Rules không thấy bản rõ key,
 * không import Kho bí mật AI hay `@app/ai-core`; composition root cài port này (`resolveForUser` + provider `anthropic-api` riêng; fake:
 * `FakeAiProvider` chung với 095 theo kịch bản harness). Không cache, không retry, không kiểm key trước. Không ném cho ca dự kiến.
 */
export interface InstructionReviewAi {
  /** Một lần gọi có cấu trúc, hạn `INSTRUCTION_REVIEW_TIMEOUT_MS`; `signal` của request (đóng hộp thoại / trang → `aborted`). */
  review(userId: number, request: InstructionReviewAiRequest, options: { readonly signal?: AbortSignal }): Promise<InstructionReviewAiCall>;
}
