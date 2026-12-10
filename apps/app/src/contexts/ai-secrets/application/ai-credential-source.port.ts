import type { AiAuthHeader, AiKeyOwner } from "../domain/ai-key.ts";
import type { CredentialUnavailable } from "../domain/secret-state.ts";

/** Bản rõ, chỉ sống trong bộ nhớ của một lần gọi. Không log. */
export interface ResolvedAiCredential {
  readonly token: string;
  readonly baseUrl: string;
  readonly model: string;
  readonly authHeader: AiAuthHeader;
}

export type ResolveCredentialResult = { readonly ok: true; readonly credential: ResolvedAiCredential } | { readonly ok: false; readonly reason: CredentialUnavailable };

/**
 * Port đọc credential cho composition root dựng provider (068/069/071/073). Đồng bộ; đọc DB và mở bí mật mỗi lần gọi
 * (không cache: thay key có hiệu lực ở lần gọi kế tiếp). Không ném cho ca dự kiến, không log.
 */
export interface AiCredentialSource {
  resolve(owner: AiKeyOwner): ResolveCredentialResult;
}
