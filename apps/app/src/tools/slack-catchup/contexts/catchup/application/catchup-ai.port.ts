/**
 * Port gọi AI của Slack Catchup (171, ADR-0071, ADR-0072). Tool không thấy key, base URL hay provider, không import `@app/ai-core` hay Kho
 * bí mật AI (L19). Composition root cài port này (`catchupAiOf`): giải credential, kiểm khoá gateway bằng dấu vân base URL của chính
 * credential đó, rồi một lần gọi provider `anthropic-api`. Không có đường sang `claude` CLI, không đường dự phòng. Không cache, không
 * retry, không log; không ném cho ca dự kiến. Chạy song song, chờ rồi gọi lại, đếm token: `MemoAiCalls` bọc port này (176).
 */

/** Gateway chưa được admin xác nhận, hoặc base URL đã đổi sau lần xác nhận: dừng tới khi admin xác nhận lại. */
export type CatchupGatewayReason = "gateway_not_confirmed" | "gateway_changed";
/** Credential AI chưa dùng được (cùng tập lý do của Kho bí mật AI, 067/073/115). */
export type CatchupCredentialReason = "key_not_set" | "key_needs_reentry" | "base_url_not_set" | "base_url_needs_reentry" | "shared_key_off";
/** Lỗi của một lần gọi. `failed` gộp lỗi tiến trình hay lỗi không rõ. */
export type CatchupCallReason = "timeout" | "key_rejected" | "access_denied" | "rate_limited" | "unreachable" | "bad_output" | "failed" | "aborted";

/** Lần gọi dùng key riêng của người tạo memo hay key chung của app (225: lỗi của key riêng là lỗi thao tác của người đó). */
export type CatchupKeySource = "user" | "app";
/** Lý do nói về chính key đã gọi. */
export const CATCHUP_AI_KEY_FAILURES: ReadonlySet<string> = new Set<CatchupCallReason>(["key_rejected", "access_denied", "rate_limited"]);

export type CatchupAiFailureReason = CatchupGatewayReason | CatchupCredentialReason | CatchupCallReason;

export interface CatchupAiRequest {
  readonly systemPrompt: string;
  /** Dữ liệu không tin cậy (tin nhắn Slack): adapter không bao giờ đưa vào log hay thông báo lỗi. */
  readonly content: string;
  readonly outputSchema: object;
}

/** Số token của một lần gọi theo gateway; `null` = gateway không báo. */
export interface CatchupAiUsage {
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
}

/** `output` đã parse JSON nhưng CHƯA kiểm schema (bên gọi kiểm). */
export type CatchupAiCall =
  | { readonly ok: true; readonly output: unknown; readonly model: string | null; readonly usage?: CatchupAiUsage }
  | {
      readonly ok: false;
      readonly reason: CatchupAiFailureReason;
      /** Key của request đã gửi; vắng = chưa giải được key, hoặc không biết của ai. */
      readonly keySource?: CatchupKeySource;
      /** Gateway bị giới hạn hoặc quá tải và bảo chờ bao nhiêu giây; vắng = không báo (176). */
      readonly retryAfterSec?: number;
      /** `false` = chưa gửi request nào vì các lần gọi của memo đã dừng trước đó (`MemoAiCalls`, 176). */
      readonly sent?: false;
    };

export interface CatchupAi {
  call(request: CatchupAiRequest, options: { readonly signal?: AbortSignal }): Promise<CatchupAiCall>;
}

/**
 * Lỗi không đổi được giữa hai lần gọi trong cùng một lần tạo memo (khoá gateway, credential, key bị từ chối, bị gateway giới hạn, bị
 * huỷ): dừng ngay, không gọi thêm. (176) `rate_limited` chỉ tới đây khi `MemoAiCalls` đã chờ và gọi lại một lần, hoặc gateway không bảo chờ bao lâu. Lỗi còn lại (`timeout`, `unreachable`, `bad_output`, `failed`) chỉ làm hỏng phần đang gọi.
 */
export const CATCHUP_AI_STOP_REASONS: ReadonlySet<CatchupAiFailureReason> = new Set<CatchupAiFailureReason>([
  "gateway_not_confirmed",
  "gateway_changed",
  "key_not_set",
  "key_needs_reentry",
  "base_url_not_set",
  "base_url_needs_reentry",
  "shared_key_off",
  "key_rejected",
  "access_denied",
  "rate_limited",
  "aborted",
]);
