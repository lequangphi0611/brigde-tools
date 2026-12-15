import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import type { JiraFlavor } from "../../shared/jira-flavor.ts";

/** DTO khai báo lại từ `/api/worklog-assistant/admin/jira*` (088 D-2; khớp server, web không import server). */
export interface JiraSettingsDto {
  readonly baseUrl: string | null;
  /** Địa chỉ đang lưu dùng `http:`. */
  readonly insecure: boolean;
}

export type JiraUnreachableReason = "timeout" | "dns" | "refused" | "tls" | "network";

/** `result` của `POST …/admin/jira/check` (200). Loại phát hiện suy ra từ `pat` (102: `cloud` → Jira Cloud). */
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

/** Lưu địa chỉ cùng loại Jira trong một lần ghi (102 D-2); response giữ `{ baseUrl, insecure }`. */
export const putJiraBaseUrl = (baseUrl: string, flavor: JiraFlavor): Promise<JiraSettingsDto> => send("PUT", BASE, { baseUrl, flavor });
export const postJiraCheck = (baseUrl: string): Promise<{ readonly result: JiraServerCheck }> => send("POST", `${BASE}/check`, { baseUrl });

// ---- Liên kết Jira của thành viên (089 D-6, chỉ admin) ----

export type JiraLinkTokenState = "connected" | "needs_reentry" | "not_connected";

/** Một hàng của `GET …/admin/links` (khai báo lại từ server). Không `key`, không `name` Jira, không dạng che. */
export interface JiraLinkRow {
  readonly userId: number;
  readonly username: string;
  readonly displayName: string | null;
  readonly linkedAt: string;
  readonly token: JiraLinkTokenState;
}

export const jiraLinksQueryKey = ["worklog-assistant", "admin", "links"] as const;

const LINKS = "/api/worklog-assistant/admin/links";
const TOKEN_STATES: readonly string[] = ["connected", "needs_reentry", "not_connected"];

/** JSON thô → danh sách hàng; hàng sai dạng bị bỏ, thân sai dạng → `null`. */
export function parseJiraLinks(json: unknown): readonly JiraLinkRow[] | null {
  const links = typeof json === "object" && json !== null ? (json as { links?: unknown }).links : undefined;
  if (!Array.isArray(links)) return null;
  return links.flatMap((raw: unknown): JiraLinkRow[] => {
    if (typeof raw !== "object" || raw === null) return [];
    const o = raw as Record<string, unknown>;
    if (typeof o.userId !== "number" || typeof o.username !== "string" || typeof o.linkedAt !== "string") return [];
    if (typeof o.token !== "string" || !TOKEN_STATES.includes(o.token)) return [];
    return [{ userId: o.userId, username: o.username, displayName: typeof o.displayName === "string" ? o.displayName : null, linkedAt: o.linkedAt, token: o.token as JiraLinkTokenState }];
  });
}

export const fetchJiraLinks = (signal?: AbortSignal): Promise<FetchResult<readonly JiraLinkRow[] | null>> => getJson(LINKS, signal, parseJiraLinks);

export type RemoveLinkOutcome = "removed" | "link_not_found" | "failed";

/** Ánh xạ phản hồi của `DELETE …/admin/links/:userId` (thuần): 200 → removed, 404 `link_not_found`, còn lại failed. */
export function removeLinkOutcomeOf(status: number | null, json: unknown): RemoveLinkOutcome {
  if (status === 200) return "removed";
  const code = typeof json === "object" && json !== null ? (json as { error?: unknown }).error : undefined;
  return status === 404 && code === "link_not_found" ? "link_not_found" : "failed";
}

/** `DELETE …/admin/links/:userId` (thân `{}`, JSON bắt buộc). Không ném. */
export async function deleteJiraLink(userId: number): Promise<RemoveLinkOutcome> {
  try {
    const res = await fetch(`${LINKS}/${encodeURIComponent(String(userId))}`, {
      method: "DELETE",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: "{}",
    });
    return removeLinkOutcomeOf(res.status, await res.json().catch(() => null));
  } catch {
    return "failed";
  }
}
