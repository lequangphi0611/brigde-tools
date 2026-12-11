import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";

/** DTO khai báo lại từ `/api/worklog-assistant/admin/jira*` (088 D-2; khớp server, web không import server). */
export interface JiraSettingsDto {
  readonly baseUrl: string | null;
  /** Địa chỉ đang lưu dùng `http:`. */
  readonly insecure: boolean;
}

export type JiraUnreachableReason = "timeout" | "dns" | "refused" | "tls" | "network";

/** `result` của `POST …/admin/jira/check` (200). */
export type JiraServerCheck =
  | { readonly kind: "ok"; readonly version: string; readonly pat: "supported" | "unsupported" | "cloud" }
  | { readonly kind: "auth_required" }
  | { readonly kind: "redirect" }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "not_jira" }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };

export const jiraSettingsQueryKey = ["worklog-assistant", "admin", "jira"] as const;

const BASE = "/api/worklog-assistant/admin/jira";

export const fetchJiraSettings = (signal?: AbortSignal): Promise<FetchResult<JiraSettingsDto>> =>
  getJson(BASE, signal, (j) => {
    const o = j as { baseUrl?: unknown; insecure?: unknown };
    return { baseUrl: typeof o.baseUrl === "string" ? o.baseUrl : null, insecure: o.insecure === true };
  });

/** Lỗi của lời gọi ghi: `code` là mã `error` của server (`reason` cho `invalid_jira_url`); `"network"` khi mạng/5xx/JSON hỏng. */
export class JiraSettingsCallError extends Error {
  readonly status: number;
  readonly code: string;
  readonly reason: string | undefined;
  constructor(status: number, code: string, reason?: string) {
    super(`worklog jira ${status} ${code}`);
    this.status = status;
    this.code = code;
    this.reason = reason;
  }
}

async function send<T>(method: "PUT" | "POST", url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    // Lời gọi ghi bắt buộc JSON (415 nếu thiếu).
    res = await fetch(url, { method, headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new JiraSettingsCallError(0, "network");
  }
  const json: unknown = await res.json().catch(() => null);
  if (res.ok) return json as T;
  const obj = typeof json === "object" && json !== null ? (json as { error?: unknown; reason?: unknown }) : {};
  const code = typeof obj.error === "string" && res.status < 500 ? obj.error : "network";
  throw new JiraSettingsCallError(res.status, code, typeof obj.reason === "string" ? obj.reason : undefined);
}

export const putJiraBaseUrl = (baseUrl: string): Promise<JiraSettingsDto> => send("PUT", BASE, { baseUrl });
export const postJiraCheck = (baseUrl: string): Promise<{ readonly result: JiraServerCheck }> => send("POST", `${BASE}/check`, { baseUrl });
