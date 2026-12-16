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

export type SharedKeyChoice = { readonly use: AiKeySource } | { readonly blocked: "key_not_set" | "key_needs_reentry" };

/**
 * (114, ADR-0052) Luật key chung: key cá nhân `set` → key cá nhân; `needs_reentry` → `key_needs_reentry` (không rơi sang key app);
 * `not_set` → key của app nếu `set`, còn lại (`not_set` / `needs_reentry`) → `key_not_set`.
 */
export function sharedKeyChoice(user: SecretState, app: SecretState): SharedKeyChoice {
  if (user === "set") return { use: "user" };
  if (user === "needs_reentry") return { blocked: "key_needs_reentry" };
  return app === "set" ? { use: "app" } : { blocked: "key_not_set" };
}

/** (114) Key đang dùng cho tính năng AI của người dùng: nguồn key, hoặc lý do không dùng được (tập lý do như 073). */
export type AiKeyInUse = { readonly source: AiKeySource } | { readonly source: "none"; readonly reason: CredentialUnavailable };

/** (114) Luật key chung rồi base URL của app (như `credentialDecision`: lý do của key trước, base URL sau). */
export function aiKeyInUseOf(baseUrl: SecretState, user: SecretState, app: SecretState): AiKeyInUse {
  const choice = sharedKeyChoice(user, app);
  if ("blocked" in choice) return { source: "none", reason: choice.blocked };
  const reason = credentialDecision(baseUrl, "set");
  return reason === null ? { source: choice.use } : { source: "none", reason };
}
