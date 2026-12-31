import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import { parseAutoLogResult, type AutoLogResultDto } from "../../shared/auto-log-result.ts";

/**
 * DTO + gọi API "Nhắc log work" (092 D-6; khai báo lại, web không import server). `GET /reminder` chỉ đọc bộ nhớ server (không bao giờ
 * chờ Jira), nên query của nó được bật, poll và tải lại theo chủ đề `worklog-assistant.reminder` mà không làm server đọc thêm Jira.
 */

export type JiraReadFailureKind = "unauthorized" | "forbidden" | "redirect" | "http" | "not_jira" | "unreachable" | "too_many_issues";

export type ShortDays =
  | { readonly state: "ok"; readonly count: number; readonly from: string | null; readonly to: string | null; readonly readAt: string | null; readonly refreshing: boolean }
  | { readonly state: "counting" }
  | { readonly state: "error"; readonly kind: string; readonly refreshing: boolean }
  | { readonly state: "unset" | "not_connected" | "needs_reentry" };

export interface WorklogReminder {
  /** YYYY-MM-DD giờ VN của server. */
  readonly today: string;
  /** ISO UTC của server lúc trả lời. */
  readonly now: string;
  /** Giờ nhắc của chính người dùng, `HH:mm` tăng dần. */
  readonly times: readonly string[];
  /** Mốc nhắc đã tới gần nhất hôm nay (giờ VN của server). */
  readonly due: { readonly time: string; readonly at: string } | null;
  readonly shortDays: ShortDays;
  /** Kết quả tự log chưa đóng, ngày cũ trước (206); vắng = không có. */
  readonly autoLogResults?: readonly AutoLogResultDto[];
}

export const worklogReminderQueryKey = ["worklog-assistant", "reminder"] as const;

const BASE = "/api/worklog-assistant/reminder";
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isDate = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);
const isTime = (x: unknown): x is string => typeof x === "string" && /^\d{2}:\d{2}$/.test(x);
const isDateOrNull = (x: unknown): x is string | null => x === null || isDate(x);

function parseShortDays(json: unknown): ShortDays | null {
  if (!isObject(json) || typeof json.state !== "string") return null;
  switch (json.state) {
    case "ok": {
      const { count, from, to, readAt, refreshing } = json;
      if (typeof count !== "number" || !Number.isInteger(count) || count < 0) return null;
      if (!isDateOrNull(from) || !isDateOrNull(to) || !(readAt === null || typeof readAt === "string") || typeof refreshing !== "boolean") return null;
      return { state: "ok", count, from, to, readAt, refreshing };
    }
    case "error":
      return typeof json.kind === "string" && typeof json.refreshing === "boolean" ? { state: "error", kind: json.kind, refreshing: json.refreshing } : null;
    case "counting":
    case "unset":
    case "not_connected":
    case "needs_reentry":
      return { state: json.state };
    default:
      return null;
  }
}

/** JSON thô → `WorklogReminder`; sai dạng → `null`. Chỉ giữ các trường đã biết. */
export function parseWorklogReminder(json: unknown): WorklogReminder | null {
  if (!isObject(json) || !isDate(json.today) || typeof json.now !== "string" || Number.isNaN(Date.parse(json.now))) return null;
  if (!Array.isArray(json.times) || !json.times.every(isTime)) return null;
  let due: WorklogReminder["due"] = null;
  if (json.due !== null) {
    if (!isObject(json.due) || !isTime(json.due.time) || typeof json.due.at !== "string" || Number.isNaN(Date.parse(json.due.at))) return null;
    due = { time: json.due.time, at: json.due.at };
  }
  const shortDays = parseShortDays(json.shortDays);
  if (shortDays === null) return null;
  // Một mục kết quả sai dạng chỉ bị bỏ, không làm mất phần nhắc.
  const results = Array.isArray(json.autoLogResults) ? json.autoLogResults.map(parseAutoLogResult).filter((r) => r !== null) : [];
  return { today: json.today, now: json.now, times: json.times as string[], due, shortDays, ...(results.length > 0 ? { autoLogResults: results } : {}) };
}

/** `GET /reminder` (không ném): 404/lỗi mạng/khác 2xx → `not_found`/`error`; thân sai dạng → `ok` với `null`. Hook đổi mọi thứ khác `ok` có dữ liệu thành lỗi. */
export function loadWorklogReminder(signal: AbortSignal): Promise<FetchResult<WorklogReminder | null>> {
  return getJson(BASE, signal, parseWorklogReminder);
}

export type SaveTimesErrorCode = "invalid_time" | "duplicate_time" | "too_many_times" | "app_error";

export type SaveTimesOutcome = { readonly ok: true; readonly times: readonly string[] } | { readonly ok: false; readonly error: SaveTimesErrorCode };

/** Phản hồi của `PUT /reminder/times` → kết quả (thuần, có test). `invalid_input`, mã lạ, lỗi mạng (`null`), thân hỏng → `app_error`. */
export function saveTimesOutcomeOf(r: { readonly status: number; readonly json: unknown } | null): SaveTimesOutcome {
  if (r === null) return { ok: false, error: "app_error" };
  if (r.status === 200) {
    const times = isObject(r.json) ? r.json.times : undefined;
    return Array.isArray(times) && times.every(isTime) ? { ok: true, times: times as string[] } : { ok: false, error: "app_error" };
  }
  const code = r.status === 400 && isObject(r.json) ? r.json.error : undefined;
  return code === "invalid_time" || code === "duplicate_time" || code === "too_many_times" ? { ok: false, error: code } : { ok: false, error: "app_error" };
}

/** `PUT /reminder/times` với cả danh sách (thay toàn bộ). Không bao giờ ném. */
export async function saveReminderTimes(times: readonly string[]): Promise<SaveTimesOutcome> {
  try {
    const res = await fetch(`${BASE}/times`, {
      method: "PUT",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ times }),
    });
    return saveTimesOutcomeOf({ status: res.status, json: await res.json().catch(() => null) });
  } catch {
    return saveTimesOutcomeOf(null);
  }
}
