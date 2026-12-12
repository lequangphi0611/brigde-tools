/**
 * DTO + gọi API kết nối Jira của chính người dùng (089 D-6; khai báo lại, web không import server). Token chỉ đi trong thân `PUT`,
 * không bao giờ vào URL, query key, log, `localStorage` hay cache của React Query.
 */

export type JiraUnreachableReason = "timeout" | "dns" | "refused" | "tls" | "network";
export type NeedsReentryReason = "url_changed" | "secret_unreadable" | "jira_rejected" | "identity_changed";
export type ConnectionState = "not_connected" | "connected" | "needs_reentry";

export interface JiraConnectionView {
  readonly state: ConnectionState;
  /** Chỉ khi `needs_reentry`. */
  readonly reason?: NeedsReentryReason;
  /** Dạng che (`…` + 4 ký tự cuối), khi có PAT. */
  readonly masked?: string;
  /** Lần lưu PAT gần nhất (ISO UTC), khi có PAT. */
  readonly updatedAt?: string;
  readonly link: { readonly displayName: string | null; readonly linkedAt: string } | null;
}

/** Kết quả một lần hỏi Jira bằng PAT: `check` của `422 jira_check_failed`, `result` của `POST …/connection/check`. */
export type JiraTokenCheck =
  | { readonly kind: "ok" }
  | { readonly kind: "unauthorized" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "identity_changed" }
  | { readonly kind: "redirect" }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "not_jira" }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };

/** Dữ liệu của query: kết nối, hoặc địa chỉ Jira chưa đặt (`409 jira_url_not_set`, đua với admin). */
export type ConnectionData = { readonly kind: "view"; readonly view: JiraConnectionView } | { readonly kind: "url_not_set" };

export const jiraConnectionQueryKey = ["worklog-assistant", "connection"] as const;

const BASE = "/api/worklog-assistant/connection";
const STATES: readonly string[] = ["not_connected", "connected", "needs_reentry"];
const REASONS: readonly string[] = ["url_changed", "secret_unreadable", "jira_rejected", "identity_changed"];
const UNREACHABLE: readonly string[] = ["timeout", "dns", "refused", "tls", "network"];

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;

/** JSON thô → `JiraConnectionView`; sai dạng → `null`. Chỉ giữ các trường đã biết. */
export function parseConnectionView(json: unknown): JiraConnectionView | null {
  if (!isObject(json) || typeof json.state !== "string" || !STATES.includes(json.state)) return null;
  const rawLink = json.link;
  let link: JiraConnectionView["link"] = null;
  if (isObject(rawLink)) {
    if (typeof rawLink.linkedAt !== "string") return null;
    link = { displayName: typeof rawLink.displayName === "string" ? rawLink.displayName : null, linkedAt: rawLink.linkedAt };
  } else if (rawLink !== null) {
    return null;
  }
  return {
    state: json.state as ConnectionState,
    ...(json.state === "needs_reentry" && typeof json.reason === "string" && REASONS.includes(json.reason) ? { reason: json.reason as NeedsReentryReason } : {}),
    ...(typeof json.masked === "string" ? { masked: json.masked } : {}),
    ...(typeof json.updatedAt === "string" ? { updatedAt: json.updatedAt } : {}),
    link,
  };
}

/** JSON thô → `JiraTokenCheck`; sai dạng → `null`. */
export function parseTokenCheck(json: unknown): JiraTokenCheck | null {
  if (!isObject(json) || typeof json.kind !== "string") return null;
  switch (json.kind) {
    case "ok":
    case "unauthorized":
    case "forbidden":
    case "identity_changed":
    case "redirect":
    case "not_jira":
      return { kind: json.kind };
    case "http":
      return typeof json.status === "number" ? { kind: "http", status: json.status } : null;
    case "unreachable":
      return typeof json.reason === "string" && UNREACHABLE.includes(json.reason) ? { kind: "unreachable", reason: json.reason as JiraUnreachableReason } : null;
    default:
      return null;
  }
}

interface RawResponse {
  readonly status: number;
  readonly json: unknown;
}

/** Gọi API; lỗi mạng → `null`. Lời gọi ghi luôn gửi `Content-Type: application/json` (415 nếu thiếu). */
async function call(method: "GET" | "PUT" | "DELETE" | "POST", url: string, body?: unknown, signal?: AbortSignal): Promise<RawResponse | null> {
  try {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? { accept: "application/json" } : { "content-type": "application/json", accept: "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(signal ? { signal } : {}),
    });
    return { status: res.status, json: await res.json().catch(() => null) };
  } catch {
    return null;
  }
}

const errorOf = (json: unknown): string | null => (isObject(json) && typeof json.error === "string" ? json.error : null);

/** `GET /connection`: kết nối, `url_not_set` khi 409 `jira_url_not_set`; lỗi khác ném (query hiện lỗi tải). */
export async function fetchConnection(signal?: AbortSignal): Promise<ConnectionData> {
  const r = await call("GET", BASE, undefined, signal);
  if (r !== null && r.status === 409 && errorOf(r.json) === "jira_url_not_set") return { kind: "url_not_set" };
  const view = r !== null && r.status === 200 ? parseConnectionView(r.json) : null;
  if (view === null) throw new Error("load failed");
  return { kind: "view", view };
}

export type SaveErrorCode =
  | "invalid_token"
  | "identity_mismatch"
  | "identity_linked_elsewhere"
  | "jira_check_failed"
  | "jira_url_not_set"
  | "secret_store_unavailable"
  | "app_error";

export type SaveOutcome =
  | { readonly ok: true; readonly view: JiraConnectionView }
  | { readonly ok: false; readonly error: SaveErrorCode; readonly check?: JiraTokenCheck };

const SAVE_CODES: readonly string[] = ["invalid_token", "identity_mismatch", "identity_linked_elsewhere", "jira_url_not_set", "secret_store_unavailable"];

/** Ánh xạ phản hồi của `PUT /connection` → kết quả Lưu (thuần, có test). Mã lạ, `invalid_input`, lỗi mạng, thân hỏng → `app_error`. */
export function saveOutcomeOf(r: RawResponse | null): SaveOutcome {
  if (r === null) return { ok: false, error: "app_error" };
  if (r.status === 200) {
    const view = parseConnectionView(r.json);
    return view === null ? { ok: false, error: "app_error" } : { ok: true, view };
  }
  const code = errorOf(r.json);
  if (code === "jira_check_failed" && isObject(r.json)) {
    const check = parseTokenCheck(r.json.check);
    return check === null ? { ok: false, error: "app_error" } : { ok: false, error: "jira_check_failed", check };
  }
  return code !== null && SAVE_CODES.includes(code) ? { ok: false, error: code as SaveErrorCode } : { ok: false, error: "app_error" };
}

/** `PUT /connection` với token vừa dán. Không ném. */
export async function putConnection(token: string): Promise<SaveOutcome> {
  return saveOutcomeOf(await call("PUT", BASE, { token }));
}

export type CheckOutcome =
  | { readonly kind: "result"; readonly result: JiraTokenCheck; readonly connection: JiraConnectionView }
  /** 409 `not_connected` / `needs_reentry` / `jira_url_not_set`: trạng thái đã đổi (đua), tải lại khối. */
  | { readonly kind: "stale" }
  | { readonly kind: "app_error" };

/** Ánh xạ phản hồi của `POST /connection/check` (thuần, có test). */
export function checkOutcomeOf(r: RawResponse | null): CheckOutcome {
  if (r === null) return { kind: "app_error" };
  if (r.status === 200 && isObject(r.json)) {
    const result = parseTokenCheck(r.json.result);
    const connection = parseConnectionView(r.json.connection);
    return result !== null && connection !== null ? { kind: "result", result, connection } : { kind: "app_error" };
  }
  const code = errorOf(r.json);
  if (r.status === 409 && (code === "not_connected" || code === "needs_reentry" || code === "jira_url_not_set")) return { kind: "stale" };
  return { kind: "app_error" };
}

/** `POST /connection/check` (thân `{}`). Không ném. */
export async function postConnectionCheck(): Promise<CheckOutcome> {
  return checkOutcomeOf(await call("POST", `${BASE}/check`, {}));
}

/** `DELETE /connection` (thân `{}`): `true` khi 200. Không ném. */
export async function deleteConnection(): Promise<boolean> {
  const r = await call("DELETE", BASE, {});
  return r !== null && r.status === 200;
}
