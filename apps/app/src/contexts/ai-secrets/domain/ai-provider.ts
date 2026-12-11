/** Provider AI của app (071, D-1; ADR-0042): cách app gọi model khi dịch. Setting không bí mật. Hàm thuần, không I/O. */
import type { CredentialUnavailable, SecretState } from "./secret-state.ts";

/** Trùng giá trị `AiProvider.id` của AI core (không import AI core). Nhãn hiển thị: "Claude CLI" / "API (LiteLLM)". */
export type AiProviderId = "claude-cli" | "anthropic-api";

export const AI_PROVIDER_IDS: readonly AiProviderId[] = ["claude-cli", "anthropic-api"];

/** Mặc định an toàn (AC-14). */
export const DEFAULT_AI_PROVIDER: AiProviderId = "claude-cli";

/** Khoá trong `SettingStore` (tiền tố `ai`: mẫu khoá không cho gạch nối). */
export const AI_PROVIDER_SETTING_KEY = "ai.provider";

export const isAiProviderId = (v: unknown): v is AiProviderId => v === "claude-cli" || v === "anthropic-api";

/** Giá trị đã lưu → provider; vắng hoặc giá trị lạ (vd. `agent-sdk`) → `claude-cli`. */
export function aiProviderOf(stored: string | null): AiProviderId {
  return isAiProviderId(stored) ? stored : DEFAULT_AI_PROVIDER;
}

/**
 * Lý do chưa chọn được `anthropic-api`, hoặc `null` nếu credential của app dùng được. Thứ tự base URL trước, key sau
 * (khớp kiểm thử 068 và trang Cài đặt AI); `null` đúng khi `resolve("app")` ok (cả hai `set`).
 */
export function apiUnavailableReason(baseUrl: SecretState, key: SecretState): CredentialUnavailable | null {
  if (baseUrl === "not_set") return "base_url_not_set";
  if (baseUrl === "needs_reentry") return "base_url_needs_reentry";
  if (key === "not_set") return "key_not_set";
  if (key === "needs_reentry") return "key_needs_reentry";
  return null;
}
