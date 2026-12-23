import { isCalendarDay } from "./day-logic.ts";

/**
 * DTO + gọi `GET /api/worklog-assistant/worklogs` (090 D-6; khai báo lại, web không import server). Ngày, giờ và "hôm nay" đều do server
 * tính theo giờ VN: web hiển thị nguyên văn, không bao giờ suy ra từ đồng hồ hay múi giờ của trình duyệt.
 */

export type JiraUnreachableReason = "timeout" | "dns" | "refused" | "tls" | "network";

/** Một worklog của chính người dùng trong ngày (`MyWorklogDayDto.worklogs[]`). */
export interface MyWorklogDto {
  readonly id: string;
  readonly issueKey: string;
  /** `null` khi Jira không trả summary hợp lệ: dòng không có ô summary. */
  readonly issueSummary: string | null;
  /** ISO UTC (`…Z`) do server chuẩn hoá từ `started` của Jira; web không dùng để hiển thị (dùng `startTime`). */
  readonly startedAt: string;
  /** "HH:mm" giờ VN do server tính. */
  readonly startTime: string;
  readonly timeSpentSeconds: number;
  /** `<địa chỉ Jira>/browse/<KEY>`. */
  readonly issueUrl: string;
  /** Description worklog (113 D-4: comment Jira đã chuẩn hoá, có thể nhiều dòng); vắng = worklog không có description. */
  readonly description?: string;
}

export interface MyWorklogDayDto {
  /** Ngày VN được hỏi (`YYYY-MM-DD`). */
  readonly date: string;
  /** Hôm nay theo giờ VN của đồng hồ server. */
  readonly today: string;
  readonly readAt: string;
  /** "HH:mm" giờ VN của `readAt`. */
  readonly readTime: string;
  readonly totalSeconds: number;
  readonly worklogs: readonly MyWorklogDto[];
}

/** Lý do đọc Jira thất bại có thể hiện cho người dùng (`422 jira_read_failed`, trừ `unauthorized`), thêm `app_error` của web. */
export type DayReadFailure =
  | { readonly kind: "forbidden" }
  | { readonly kind: "redirect" }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "not_jira" }
  | { readonly kind: "too_large" }
  | { readonly kind: "too_many_issues" }
  | { readonly kind: "too_many_worklogs" }
  | { readonly kind: "incomplete" }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason }
  /** Lỗi mạng, phản hồi không đúng dạng, mã HTTP ngoài D-6. */
  | { readonly kind: "app_error" };

/** Trạng thái kết nối chặn việc đọc (409, hoặc 422 `unauthorized`: kết nối đã chuyển sang cần nhập lại). */
export type DayConnectionReason = "unset" | "not_connected" | "needs_reentry";

/** Kết quả một lần đọc ngày (dữ liệu của query): không bao giờ ném. */
export type DayRead =
  | { readonly kind: "ok"; readonly day: MyWorklogDayDto }
  | { readonly kind: "invalid_date" }
  | { readonly kind: "connection"; readonly reason: DayConnectionReason }
  | { readonly kind: "failed"; readonly failure: DayReadFailure };

/** `date` vắng = hôm nay của server. Không có bí mật trong key (chỉ chuỗi ngày của URL). */
export const worklogDayQueryKey = (date: string | undefined) => ["worklog-assistant", "worklogs", date ?? "today"] as const;

const URL_PATH = "/api/worklog-assistant/worklogs";

/** URL của API cho `date` của trang: chuỗi gửi nguyên văn (server quyết đúng/sai), vắng thì không có query. */
export function worklogDayUrl(date: string | undefined): string {
  return date === undefined ? URL_PATH : `${URL_PATH}?date=${encodeURIComponent(date)}`;
}

const HM_RE = /^\d{2}:\d{2}$/;
const UNREACHABLE: readonly string[] = ["timeout", "dns", "refused", "tls", "network"];
const APP_ERROR: DayRead = { kind: "failed", failure: { kind: "app_error" } };

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isSeconds = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0;

function parseWorklog(json: unknown): MyWorklogDto | null {
  if (!isObject(json)) return null;
  const { id, issueKey, issueSummary, startedAt, startTime, timeSpentSeconds, issueUrl, description } = json;
  if (typeof id !== "string" || typeof issueKey !== "string" || typeof startedAt !== "string") return null;
  if (typeof startTime !== "string" || !HM_RE.test(startTime) || !isSeconds(timeSpentSeconds)) return null;
  if (issueSummary !== null && typeof issueSummary !== "string") return null;
  // Link mở tab mới: chỉ nhận http(s) (server dựng từ địa chỉ Jira đã kiểm), không bao giờ `javascript:`.
  if (typeof issueUrl !== "string" || !/^https?:\/\//i.test(issueUrl)) return null;
  // 113 D-5: khoá tuỳ chọn; có mà không phải chuỗi → phản hồi hỏng như các khoá khác.
  if (description !== undefined && typeof description !== "string") return null;
  return { id, issueKey, issueSummary, startedAt, startTime, timeSpentSeconds, issueUrl, ...(description !== undefined ? { description } : {}) };
}

/** JSON thô của 200 → `MyWorklogDayDto` (chỉ giữ các trường đã biết); sai dạng → `null`. */
export function parseWorklogDay(json: unknown): MyWorklogDayDto | null {
  if (!isObject(json)) return null;
  const { date, today, readAt, readTime, totalSeconds, worklogs } = json;
  if (typeof date !== "string" || !isCalendarDay(date) || typeof today !== "string" || !isCalendarDay(today)) return null;
  if (typeof readAt !== "string" || typeof readTime !== "string" || !HM_RE.test(readTime) || !isSeconds(totalSeconds)) return null;
  if (!Array.isArray(worklogs)) return null;
  const parsed: MyWorklogDto[] = [];
  for (const w of worklogs) {
    const one = parseWorklog(w);
    if (one === null) return null;
    parsed.push(one);
  }
  return { date, today, readAt, readTime, totalSeconds, worklogs: parsed };
}

/** `read` của `422 jira_read_failed` → kết quả; `unauthorized` → cần nhập lại (AC-9, GATE 2 làm rõ 4); lạ → `app_error`. */
export function readFailureOf(read: unknown): DayRead {
  if (!isObject(read) || typeof read.kind !== "string") return APP_ERROR;
  switch (read.kind) {
    case "unauthorized":
      return { kind: "connection", reason: "needs_reentry" };
    case "forbidden":
    case "redirect":
    case "not_jira":
    case "too_large":
    case "too_many_issues":
    case "too_many_worklogs":
    case "incomplete":
      return { kind: "failed", failure: { kind: read.kind } };
    case "http":
      return typeof read.status === "number" && Number.isInteger(read.status) ? { kind: "failed", failure: { kind: "http", status: read.status } } : APP_ERROR;
    case "unreachable":
      return typeof read.reason === "string" && UNREACHABLE.includes(read.reason)
        ? { kind: "failed", failure: { kind: "unreachable", reason: read.reason as JiraUnreachableReason } }
        : APP_ERROR;
    default:
      return APP_ERROR;
  }
}

/** Ánh xạ phản hồi (status + JSON; `null` = lỗi mạng) → `DayRead` (thuần, có test). */
export function dayReadOf(r: { readonly status: number; readonly json: unknown } | null): DayRead {
  if (r === null) return APP_ERROR;
  const error = isObject(r.json) && typeof r.json.error === "string" ? r.json.error : null;
  if (r.status === 200) {
    const day = parseWorklogDay(r.json);
    return day === null ? APP_ERROR : { kind: "ok", day };
  }
  if (r.status === 400 && error === "invalid_date") return { kind: "invalid_date" };
  if (r.status === 409) {
    if (error === "jira_url_not_set") return { kind: "connection", reason: "unset" };
    if (error === "not_connected" || error === "needs_reentry") return { kind: "connection", reason: error };
    return APP_ERROR;
  }
  if (r.status === 422 && error === "jira_read_failed" && isObject(r.json)) return readFailureOf(r.json.read);
  return APP_ERROR;
}

/**
 * Một lần đọc (mỗi lần gọi là một lần server đọc Jira, trừ khi bị chặn trước). Không ném, trừ khi bị huỷ (`signal`): khi đó React Query bỏ
 * kết quả. `cache: "no-store"` để trình duyệt không trả bản cũ.
 */
export async function fetchWorklogDay(date: string | undefined, signal?: AbortSignal): Promise<DayRead> {
  let res: Response;
  try {
    res = await fetch(worklogDayUrl(date), { headers: { accept: "application/json" }, cache: "no-store", ...(signal ? { signal } : {}) });
  } catch (e) {
    if (signal?.aborted) throw e;
    return APP_ERROR;
  }
  return dayReadOf({ status: res.status, json: await res.json().catch(() => null) });
}

// ---- 130: nháp chưa log của ngày đang xem (`GET /api/worklog-assistant/drafts?date=`, 095 D-11; khai báo lại, chỉ các trường trang ngày dùng) ----

/** Một dòng nháp (chưa log lên Jira: dòng log xong rời nháp, 096). */
export interface DayDraftEntryDto {
  readonly id: number;
  readonly logTicket: string | null;
  readonly workRef: string | null;
  /** `null` = dòng thiếu giờ (095): không cộng vào tổng nháp. */
  readonly durationMinutes: number | null;
  readonly description: string;
}

export interface DayDraftsDto {
  readonly date: string;
  readonly entries: readonly DayDraftEntryDto[];
}

/** Kết quả một lần đọc nháp: không bao giờ ném. `invalid_date` = ngày sai hoặc tương lai (khối không hiện). */
export type DayDraftsRead = { readonly kind: "ok"; readonly drafts: DayDraftsDto } | { readonly kind: "invalid_date" } | { readonly kind: "app_error" };

/** Khoá riêng của trang ngày (130 D-5): không dùng chung khoá `["worklog-assistant","drafts",date]` với form nháp của trang chat. */
export const dayDraftsQueryKey = (date: string) => ["worklog-assistant", "day-drafts", date] as const;

const isIntOrNull = (x: unknown): x is number | null => x === null || (typeof x === "number" && Number.isInteger(x));
const isStrOrNull = (x: unknown): x is string | null => x === null || typeof x === "string";

function parseDraftEntry(json: unknown): DayDraftEntryDto | null {
  if (!isObject(json)) return null;
  const { id, logTicket, workRef, durationMinutes, description } = json;
  if (typeof id !== "number" || !Number.isInteger(id) || !isStrOrNull(logTicket) || !isStrOrNull(workRef)) return null;
  if (!isIntOrNull(durationMinutes) || (durationMinutes !== null && durationMinutes < 0) || typeof description !== "string") return null;
  return { id, logTicket, workRef, durationMinutes, description };
}

/** JSON thô của `GET /drafts` 200 → `DayDraftsDto`; sai dạng → `null`. */
export function parseDayDrafts(json: unknown): DayDraftsDto | null {
  if (!isObject(json)) return null;
  const { date, entries } = json;
  if (typeof date !== "string" || !isCalendarDay(date) || !Array.isArray(entries)) return null;
  const parsed: DayDraftEntryDto[] = [];
  for (const e of entries) {
    const one = parseDraftEntry(e);
    if (one === null) return null;
    parsed.push(one);
  }
  return { date, entries: parsed };
}

/** Phản hồi `GET /drafts` → kết quả (thuần, có test). */
export function dayDraftsReadOf(r: { readonly status: number; readonly json: unknown } | null): DayDraftsRead {
  if (r === null) return { kind: "app_error" };
  if (r.status === 200) {
    const drafts = parseDayDrafts(r.json);
    return drafts === null ? { kind: "app_error" } : { kind: "ok", drafts };
  }
  if (r.status === 400 && isObject(r.json) && r.json.error === "invalid_date") return { kind: "invalid_date" };
  return { kind: "app_error" };
}

/** Đọc nháp một ngày (đọc DB của app, không gọi Jira). Không ném, trừ khi bị huỷ (`signal`). */
export async function fetchDayDrafts(date: string, signal?: AbortSignal): Promise<DayDraftsRead> {
  let res: Response;
  try {
    res = await fetch(`/api/worklog-assistant/drafts?date=${encodeURIComponent(date)}`, {
      headers: { accept: "application/json" },
      cache: "no-store",
      ...(signal ? { signal } : {}),
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    return { kind: "app_error" };
  }
  return dayDraftsReadOf({ status: res.status, json: await res.json().catch(() => null) });
}
