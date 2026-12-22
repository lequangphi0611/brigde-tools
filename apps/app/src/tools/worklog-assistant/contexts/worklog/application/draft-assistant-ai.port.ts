/**
 * Lý do key AI cá nhân chưa dùng được (073 D-5): tool hiện Notice + nút dẫn tới trang Key AI (`key_*`) hoặc báo admin (`base_url_*`).
 * (114) `key_not_set` = không có key riêng và không có key chung dùng được. (115) `shared_key_off` = không có key riêng và admin tắt key
 * chung cho Worklog Assistant (Notice + nút tới trang Key AI, như `key_*`).
 */
export type AiCredentialReason = "key_not_set" | "key_needs_reentry" | "base_url_not_set" | "base_url_needs_reentry" | "shared_key_off";

/** Lỗi của một lần gọi AI soạn nháp (095 D-7). `failed` gộp lỗi tiến trình/không rõ (`process_failed`, `credential_unsupported`). */
export type DraftAiFailureReason = AiCredentialReason | "timeout" | "key_rejected" | "access_denied" | "rate_limited" | "unreachable" | "bad_output" | "failed" | "aborted";

export interface DraftAiRequest {
  readonly systemPrompt: string;
  /** Dữ liệu không tin cậy (lời kể, ticket, instruction): adapter không bao giờ đưa vào log hay thông báo lỗi. */
  readonly content: string;
  readonly outputSchema: object;
}

/** (114, ADR-0052) Nguồn key của lần gọi: `user` = key AI cá nhân, `app` = key chung (key của app). Chỉ để ghi log, không ra HTTP. */
export type AiKeySource = "user" | "app";

/**
 * `output` đã parse JSON nhưng CHƯA kiểm schema (bên gọi kiểm bằng `parseDraftAiOutput`). (114) `keySource` có khi lần gọi đã tới provider
 * (thành công, hoặc lỗi gọi); lỗi thiếu key/base URL không có.
 */
export type DraftAiCall =
  | { readonly ok: true; readonly output: unknown; readonly model: string | null; readonly keySource: AiKeySource }
  | { readonly ok: false; readonly reason: DraftAiFailureReason; readonly keySource?: AiKeySource };

/**
 * Gọi AI soạn nháp bằng key AI cá nhân của người đang dùng, (114, ADR-0052) hoặc key chung khi họ chưa có key riêng (095 D-7, ADR-0046). Worklog không thấy bản rõ key, không import
 * Kho bí mật AI hay `@app/ai-core`; composition root cài port này (`resolveForUser` + provider `anthropic-api`; fake: `FakeAiProvider` theo
 * kịch bản harness). Không cache, không retry. Không ném cho ca dự kiến.
 */
export interface DraftAssistantAi {
  /** Key của người này dùng được chưa (đồng bộ, không gọi mạng). */
  status(userId: number): "ready" | AiCredentialReason;
  /** Một lần gọi có cấu trúc, hạn 60 giây; `signal` của request (đóng trang → `aborted`). */
  draft(userId: number, request: DraftAiRequest, options: { readonly signal?: AbortSignal }): Promise<DraftAiCall>;
}
