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
