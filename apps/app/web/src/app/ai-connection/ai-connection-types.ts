/**
 * DTO dùng chung của kiểm thử kết nối LiteLLM và key AI (068 D-2, 073 D-4; khớp server, web không import server). Chỉ dạng che.
 * Dùng bởi Cài đặt AI (`admin/ai-settings`, key của app) và Key AI của bạn (`identity`, key cá nhân).
 */
export type AiAuthHeader = "bearer" | "x-api-key";

export type SecretState = "not_set" | "set" | "needs_reentry";

/** Một key đã lưu (của app hoặc của một người dùng): dạng che + model + kiểu header. */
export type AiKeyView =
  | { readonly state: "not_set" }
  | { readonly state: "set" | "needs_reentry"; readonly masked: string; readonly model: string; readonly authHeader: AiAuthHeader; readonly updatedAt: string };

export type CredentialUnavailable = "base_url_not_set" | "base_url_needs_reentry" | "key_not_set" | "key_needs_reentry";
export type AiConnectionHttpFailure = "key_rejected" | "access_denied" | "not_found" | "rate_limited" | "gateway_error";
export type GatewayUnreachable = "tls_untrusted" | "tls_hostname" | "tls_expired" | "dns" | "refused" | "reset" | "timeout" | "network";

/** Body 200 của `POST …/check` (068 D-2; cùng dạng ở `/api/admin/ai-settings/check` và `/api/account/ai-key/check`). */
export type AiConnectionCheck =
  | { readonly result: "ok"; readonly source: "saved" | "form"; readonly models: readonly string[]; readonly truncated: boolean; readonly modelListed?: boolean }
  | { readonly result: CredentialUnavailable }
  | { readonly result: AiConnectionHttpFailure; readonly status: number }
  | { readonly result: "bad_response" }
  | { readonly result: "unreachable"; readonly reason: GatewayUnreachable };

/** Thân `PUT` lưu key: ô token trống thì không có `token`. */
export interface KeyBody {
  readonly token?: string;
  readonly model: string;
  readonly authHeader: AiAuthHeader;
}

export interface CheckBody {
  readonly token?: string;
  readonly authHeader?: AiAuthHeader;
}

/** Lỗi gọi app (mạng, 5xx lạ): không có kết quả từ gateway. */
export type AppCallFailure = { readonly result: "app_error" };

/** Kết quả của một lần gọi `POST …/check` ở web: 400 `invalid_token` và lỗi gọi app thành kết quả để trang hiện. */
export type CheckOutcome = AiConnectionCheck | AppCallFailure | { readonly result: "invalid_token" };
