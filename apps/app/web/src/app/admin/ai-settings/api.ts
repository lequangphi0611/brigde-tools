import { getJson, type FetchResult } from "../../../shared/api/get-json.ts";

/** DTO khai báo lại từ `/api/admin/ai-settings*` (067 D-6, 068 D-2; khớp server, web không import server). Chỉ dạng che. */
export type AiAuthHeader = "bearer" | "x-api-key";

export type AiBaseUrlView =
  | { readonly state: "not_set" }
  | { readonly state: "set"; readonly masked: string; readonly fingerprint: string; readonly updatedAt: string }
  | { readonly state: "needs_reentry"; readonly updatedAt: string };

export type AiAppKeyView =
  | { readonly state: "not_set" }
  | { readonly state: "set" | "needs_reentry"; readonly masked: string; readonly model: string; readonly authHeader: AiAuthHeader; readonly updatedAt: string };

export interface AiSettingsView {
  readonly baseUrl: AiBaseUrlView;
  readonly appKey: AiAppKeyView;
}

export type CredentialUnavailable = "base_url_not_set" | "base_url_needs_reentry" | "key_not_set" | "key_needs_reentry";
export type AiConnectionHttpFailure = "key_rejected" | "access_denied" | "not_found" | "rate_limited" | "gateway_error";
export type GatewayUnreachable = "tls_untrusted" | "tls_hostname" | "tls_expired" | "dns" | "refused" | "reset" | "timeout" | "network";

/** Body 200 của `POST /api/admin/ai-settings/check` (068 D-2). */
export type AiConnectionCheck =
  | { readonly result: "ok"; readonly source: "saved" | "form"; readonly models: readonly string[]; readonly truncated: boolean; readonly modelListed?: boolean }
  | { readonly result: CredentialUnavailable }
  | { readonly result: AiConnectionHttpFailure; readonly status: number }
  | { readonly result: "bad_response" }
  | { readonly result: "unreachable"; readonly reason: GatewayUnreachable };

export interface AppKeyBody {
  readonly token?: string;
  readonly model: string;
  readonly authHeader: AiAuthHeader;
}

export interface CheckBody {
  readonly token?: string;
  readonly authHeader?: AiAuthHeader;
}

export const aiSettingsQueryKey = ["admin", "ai-settings"] as const;

/** Provider AI của app (071 D-1, D-3): `GET|PUT /api/admin/ai-settings/provider`. */
export type AiProviderId = "claude-cli" | "anthropic-api";

export interface AiProviderView {
  readonly provider: AiProviderId;
  readonly api: { readonly available: true } | { readonly available: false; readonly reason: CredentialUnavailable };
}

/** Query con của `["admin", "ai-settings"]`: chủ đề `admin.aiSettings` và mọi lần ghi của trang invalidate theo tiền tố (071 D-3). */
export const aiProviderQueryKey = [...aiSettingsQueryKey, "provider"] as const;

const BASE = "/api/admin/ai-settings";

export const fetchAiSettings = (signal?: AbortSignal): Promise<FetchResult<AiSettingsView>> => getJson(BASE, signal, (j) => j as AiSettingsView);
export const fetchAiProvider = (signal?: AbortSignal): Promise<FetchResult<AiProviderView>> => getJson(`${BASE}/provider`, signal, (j) => j as AiProviderView);

/** Lỗi của lời gọi ghi: `code` là mã `error` của server (`reason` cho `invalid_base_url`); `"network"` khi mạng/5xx lạ/JSON hỏng. */
export class AiSettingsCallError extends Error {
  readonly status: number;
  readonly code: string;
  readonly reason: string | undefined;
  constructor(status: number, code: string, reason?: string) {
    super(`admin ai-settings ${status} ${code}`);
    this.status = status;
    this.code = code;
    this.reason = reason;
  }
}

/** Mã lỗi server giữ nguyên kể cả khi 5xx (vd. `secret_store_unavailable` là 500). */
const KNOWN_SERVER_ERRORS = new Set(["secret_store_unavailable"]);

async function send<T>(method: "PUT" | "POST" | "DELETE", url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method, headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new AiSettingsCallError(0, "network");
  }
  const json: unknown = await res.json().catch(() => null);
  if (res.ok) return json as T;
  const obj = typeof json === "object" && json !== null ? (json as { error?: unknown; reason?: unknown }) : {};
  const error = typeof obj.error === "string" ? obj.error : undefined;
  const code = error !== undefined && (res.status < 500 || KNOWN_SERVER_ERRORS.has(error)) ? error : "network";
  throw new AiSettingsCallError(res.status, code, typeof obj.reason === "string" ? obj.reason : undefined);
}

export const putBaseUrl = (baseUrl: string): Promise<AiSettingsView> => send("PUT", `${BASE}/base-url`, { baseUrl });
export const putAppKey = (body: AppKeyBody): Promise<AiSettingsView> => send("PUT", `${BASE}/app-key`, body);
export const deleteAppKey = (): Promise<AiSettingsView> => send("DELETE", `${BASE}/app-key`, {});
export const postCheck = (body: CheckBody): Promise<AiConnectionCheck> => send("POST", `${BASE}/check`, body);
export const putProvider = (provider: AiProviderId): Promise<AiProviderView> => send("PUT", `${BASE}/provider`, { provider });
