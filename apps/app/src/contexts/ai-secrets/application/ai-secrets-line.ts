import type { OpenFailure } from "./secret-cipher.port.ts";
import type { SecretState } from "../domain/secret-state.ts";

/** Trường của dòng `CHECK` (068, D-5): chỉ mã, số đếm, thời gian. */
export interface CheckLineFields {
  readonly by: number;
  readonly source: "saved" | "form";
  readonly result: string;
  readonly status?: number;
  readonly reason?: string;
  /** Số id hợp lệ khác nhau gateway trả (0 khi không gọi hoặc thất bại). */
  readonly models: number;
  readonly listed: "yes" | "no" | "-";
  readonly ms: number;
}

/**
 * Dòng log `[ai-secrets]` (067, D-7; 068, D-5). KHÔNG bao giờ chứa token, đuôi che, base URL, host, dấu vân, model, id trong danh sách model, đường dẫn file.
 */
export const aiSecretsLine = {
  state: (baseUrl: SecretState, appKey: SecretState): string => `[ai-secrets] STATE baseUrl=${baseUrl} appKey=${appKey}`,
  baseUrlSaved: (by: number): string => `[ai-secrets] BASE_URL_SAVED by=${by}`,
  keySaved: (by: number, token: "replaced" | "kept"): string => `[ai-secrets] KEY_SAVED owner=app by=${by} token=${token}`,
  keyDeleted: (by: number): string => `[ai-secrets] KEY_DELETED owner=app by=${by}`,
  masterKeyCreated: (keyId: string): string => `[ai-secrets] MASTER_KEY_CREATED keyId=${keyId}`,
  masterKeySetAside: (): string => `[ai-secrets] MASTER_KEY_SET_ASIDE reason=invalid`,
  needsReentry: (field: "token" | "base_url", reason: OpenFailure): string => `[ai-secrets] NEEDS_REENTRY field=${field} owner=app reason=${reason}`,
  fail: (code: string): string => `[ai-secrets] FAIL reason=secret_store_unavailable code=${code}`,
  check: (f: CheckLineFields): string =>
    `[ai-secrets] CHECK by=${f.by} source=${f.source} result=${f.result}${f.status !== undefined ? ` status=${f.status}` : ""}${f.reason !== undefined ? ` reason=${f.reason}` : ""} models=${f.models} listed=${f.listed} ms=${f.ms}`,
};
