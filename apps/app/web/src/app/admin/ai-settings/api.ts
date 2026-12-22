import { getJson, type FetchResult } from "../../../shared/api/get-json.ts";

import type { AiConnectionCheck, AiKeyView, CheckBody, CredentialUnavailable, KeyBody } from "../../ai-connection/ai-connection-types.ts";

/** DTO khai báo lại từ `/api/admin/ai-settings*` (067 D-6, 068 D-2; khớp server, web không import server). Chỉ dạng che. Kiểu chung với 073 ở `ai-connection/`. */
export type { AiAuthHeader, AiConnectionCheck, AiConnectionHttpFailure, CheckBody, CredentialUnavailable, GatewayUnreachable } from "../../ai-connection/ai-connection-types.ts";

export type AiBaseUrlView =
  | { readonly state: "not_set" }
  | { readonly state: "set"; readonly masked: string; readonly fingerprint: string; readonly updatedAt: string }
  | { readonly state: "needs_reentry"; readonly updatedAt: string };

export type AiAppKeyView = AiKeyView;

export interface AiSettingsView {
  readonly baseUrl: AiBaseUrlView;
  readonly appKey: AiAppKeyView;
}

export type AppKeyBody = KeyBody;

export const aiSettingsQueryKey = ["admin", "ai-settings"] as const;

/** Provider AI của app (071 D-1, D-3): `GET|PUT /api/admin/ai-settings/provider`. */
export type AiProviderId = "claude-cli" | "anthropic-api";

export interface AiProviderView {
  readonly provider: AiProviderId;
  readonly api: { readonly available: true } | { readonly available: false; readonly reason: CredentialUnavailable };
}

/** Query con của `["admin", "ai-settings"]`: chủ đề `admin.aiSettings` và mọi lần ghi của trang invalidate theo tiền tố (071 D-3). */
export const aiProviderQueryKey = [...aiSettingsQueryKey, "provider"] as const;

/**
 * Phạm vi key chung theo tính năng (115 D-4): `GET|PUT /api/admin/ai-settings/shared-key-scope`. Mã tính năng là chuỗi do server khai
 * (danh mục), thứ tự = thứ tự hiển thị; web gắn nhãn theo mã (`ai-connection/shared-key-features.ts`).
 */
export interface SharedKeyScopeView {
  readonly features: readonly { readonly feature: string; readonly shared: boolean }[];
}

/** Query con của `["admin", "ai-settings"]` như provider: tải lại theo chủ đề `admin.aiSettings`, focus và mọi lần ghi của trang. */
export const sharedKeyScopeQueryKey = [...aiSettingsQueryKey, "shared-key-scope"] as const;

const BASE = "/api/admin/ai-settings";

export const fetchAiSettings = (signal?: AbortSignal): Promise<FetchResult<AiSettingsView>> => getJson(BASE, signal, (j) => j as AiSettingsView);
export const fetchAiProvider = (signal?: AbortSignal): Promise<FetchResult<AiProviderView>> => getJson(`${BASE}/provider`, signal, (j) => j as AiProviderView);
export const fetchSharedKeyScope = (signal?: AbortSignal): Promise<FetchResult<SharedKeyScopeView>> =>
  getJson(`${BASE}/shared-key-scope`, signal, (j) => j as SharedKeyScopeView);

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
export const putSharedKeyScope = (feature: string, shared: boolean): Promise<SharedKeyScopeView> => send("PUT", `${BASE}/shared-key-scope`, { feature, shared });
