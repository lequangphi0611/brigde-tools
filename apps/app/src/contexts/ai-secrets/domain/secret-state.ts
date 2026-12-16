/** Trạng thái bí mật (067, D-5). */
export type SecretState = "not_set" | "set" | "needs_reentry";

export type CredentialUnavailable = "key_not_set" | "key_needs_reentry" | "base_url_not_set" | "base_url_needs_reentry";

/** Lý do không giao được credential, hoặc `null` nếu dùng được. Ưu tiên lý do của key, rồi base URL. */
export function credentialDecision(baseUrl: SecretState, key: SecretState): CredentialUnavailable | null {
  if (key === "not_set") return "key_not_set";
  if (key === "needs_reentry") return "key_needs_reentry";
  if (baseUrl === "not_set") return "base_url_not_set";
  if (baseUrl === "needs_reentry") return "base_url_needs_reentry";
  return null;
}

/** (114, ADR-0052) Nguồn key của một lần gọi AI của người dùng: `user` = key cá nhân, `app` = key chung (key của app). */
export type AiKeySource = "user" | "app";

/**
 * (115, ADR-0052 Bổ sung 115) Mã một tính năng trong danh mục tính năng key chung. Chuỗi mờ: danh mục do nền tảng khai
 * (`server/`), Kho bí mật AI nhận như dữ liệu và không biết tính năng là gì.
 */
export type SharedKeyFeatureId = string;

/** (115) Lý do không giao được credential cho một lần gọi theo người dùng: tập 073 + `shared_key_off` (tính năng ngoài phạm vi key chung). */
export type UserCredentialUnavailable = CredentialUnavailable | "shared_key_off";

export type SharedKeyChoice = { readonly use: AiKeySource } | { readonly blocked: "key_not_set" | "key_needs_reentry" | "shared_key_off" };

/**
 * (114, ADR-0052; 115 D-2) Luật key chung: key cá nhân `set` → key cá nhân; `needs_reentry` → `key_needs_reentry` (không rơi sang
 * key app); `not_set` + tính năng ngoài phạm vi key chung → `shared_key_off` (dù key app thế nào); `not_set` + tính năng trong phạm vi
 * → key của app nếu `set`, còn lại (`not_set` / `needs_reentry`) → `key_not_set`. Phạm vi chỉ thu hẹp, không chọn chủ key.
 */
export function sharedKeyChoice(user: SecretState, app: SecretState, sharedForFeature: boolean): SharedKeyChoice {
  if (user === "set") return { use: "user" };
  if (user === "needs_reentry") return { blocked: "key_needs_reentry" };
  if (!sharedForFeature) return { blocked: "shared_key_off" };
  return app === "set" ? { use: "app" } : { blocked: "key_not_set" };
}

/** (114) Key đang dùng cho tính năng AI của người dùng: nguồn key, hoặc lý do không dùng được (tập lý do như 073). */
export type AiKeyInUse = { readonly source: AiKeySource } | { readonly source: "none"; readonly reason: CredentialUnavailable };

/** (115) Quyết định key cho một lần gọi của người dùng với một tính năng: như `AiKeyInUse`, tập lý do thêm `shared_key_off`. */
export type UserAiKeyDecision = { readonly source: AiKeySource } | { readonly source: "none"; readonly reason: UserCredentialUnavailable };

/** Base URL sau khi đã chọn được key (lý do của key luôn thắng lý do base URL, như `credentialDecision`). */
function withBaseUrl(baseUrl: SecretState, use: AiKeySource): AiKeyInUse {
  const reason = credentialDecision(baseUrl, "set");
  return reason === null ? { source: use } : { source: "none", reason };
}

/** (115, D-2) Luật key chung có phạm vi rồi base URL của app; lý do key (kể cả `shared_key_off`) thắng lý do base URL. */
export function userAiKeyDecision(baseUrl: SecretState, user: SecretState, app: SecretState, sharedForFeature: boolean): UserAiKeyDecision {
  const choice = sharedKeyChoice(user, app, sharedForFeature);
  return "blocked" in choice ? { source: "none", reason: choice.blocked } : withBaseUrl(baseUrl, choice.use);
}

/**
 * (114) Luật key chung rồi base URL của app (như `credentialDecision`: lý do của key trước, base URL sau). (115) Giữ nghĩa "theo
 * key": không xét phạm vi key chung (trang Key AI nêu tính năng bị tắt riêng, `excludedFeatures`).
 */
export function aiKeyInUseOf(baseUrl: SecretState, user: SecretState, app: SecretState): AiKeyInUse {
  if (user === "set") return withBaseUrl(baseUrl, "user");
  if (user === "needs_reentry") return { source: "none", reason: "key_needs_reentry" };
  return app === "set" ? withBaseUrl(baseUrl, "app") : { source: "none", reason: "key_not_set" };
}
