import type { OpenFailure } from "../../../shared/ports/secret-cipher.port.ts";
import type { AiKeyOwner } from "../domain/ai-key.ts";
import type { AiProviderId } from "../domain/ai-provider.ts";
import type { CredentialUnavailable, SecretState, SharedKeyFeatureId } from "../domain/secret-state.ts";

/** Trường của dòng `CHECK` (068, D-5): chỉ mã, số đếm, thời gian. */
export interface CheckLineFields {
  /** userId của admin bấm "Kiểm thử" (068), hoặc `system` khi kiểm môi trường của app gọi (072, D-4). */
  readonly by: number | "system";
  readonly source: "saved" | "form";
  readonly result: string;
  readonly status?: number;
  readonly reason?: string;
  /** Số id hợp lệ khác nhau gateway trả (0 khi không gọi hoặc thất bại). */
  readonly models: number;
  readonly listed: "yes" | "no" | "-";
  readonly ms: number;
  /** (072, D-7) Chỉ khi `unreachable`: mã Node an toàn hoặc `other`; `null` → `none`. Nối cuối dòng. */
  readonly cause?: string | null;
  /** (073, D-3) Key của ai được kiểm: `app` hoặc `user` (luôn là key của chính `by`). Nối cuối dòng, sau `cause`. */
  readonly key: "app" | "user";
}

/**
 * Dòng log `[ai-secrets]` (067, D-7; 068, D-5; 071, D-1; 073, D-6; 115, D-3). KHÔNG bao giờ chứa token, đuôi che, base URL, host, dấu vân, model, id trong danh sách model, đường dẫn file.
 */
export const aiSecretsLine = {
  state: (baseUrl: SecretState, appKey: SecretState): string => `[ai-secrets] STATE baseUrl=${baseUrl} appKey=${appKey}`,
  baseUrlSaved: (by: number): string => `[ai-secrets] BASE_URL_SAVED by=${by}`,
  /** (073, D-6) `owner=app` hoặc `owner=user:<id>`. */
  keySaved: (by: number, token: "replaced" | "kept", owner: AiKeyOwner): string => `[ai-secrets] KEY_SAVED owner=${owner} by=${by} token=${token}`,
  keyDeleted: (by: number, owner: AiKeyOwner): string => `[ai-secrets] KEY_DELETED owner=${owner} by=${by}`,
  keyDeleteRejected: (by: number): string => `[ai-secrets] KEY_DELETE_REJECTED owner=app by=${by} reason=provider_in_use`,
  providerSet: (by: number, provider: AiProviderId): string => `[ai-secrets] PROVIDER_SET by=${by} provider=${provider}`,
  providerRejected: (by: number, reason: CredentialUnavailable): string => `[ai-secrets] PROVIDER_REJECTED by=${by} reason=${reason}`,
  /** (115, D-3) Mã tính năng lấy từ danh mục (không phải bí mật, đã kiểm dạng). */
  sharedScopeSet: (by: number, feature: SharedKeyFeatureId, shared: boolean): string => `[ai-secrets] SHARED_SCOPE_SET by=${by} feature=${feature} shared=${shared ? "on" : "off"}`,
  masterKeyCreated: (keyId: string): string => `[ai-secrets] MASTER_KEY_CREATED keyId=${keyId}`,
  masterKeySetAside: (): string => `[ai-secrets] MASTER_KEY_SET_ASIDE reason=invalid`,
  needsReentry: (field: "token" | "base_url", reason: OpenFailure): string => `[ai-secrets] NEEDS_REENTRY field=${field} owner=app reason=${reason}`,
  fail: (code: string): string => `[ai-secrets] FAIL reason=secret_store_unavailable code=${code}`,
  check: (f: CheckLineFields): string =>
    `[ai-secrets] CHECK by=${f.by} source=${f.source} result=${f.result}${f.status !== undefined ? ` status=${f.status}` : ""}${f.reason !== undefined ? ` reason=${f.reason}` : ""} models=${f.models} listed=${f.listed} ms=${f.ms}${f.cause !== undefined ? ` cause=${f.cause ?? "none"}` : ""} key=${f.key}`,
};
