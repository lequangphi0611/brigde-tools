import { isCalendarDay, readFailureOf, type DayReadFailure } from "../day/index.ts";

/**
 * DTO + gọi `GET /api/worklog-assistant/calendar` và `PUT`/`DELETE /api/worklog-assistant/days-off/:date` (091 D-6; khai báo lại, web
 * không import server). Ngày, "hôm nay", `maxDate`, trạng thái ngày (gồm luật 7h) đều do server tính theo giờ VN: web hiển thị nguyên văn.
 */

export type DayBaseStatus = "weekend" | "future" | "today" | "short" | "ok";
export type DayStatus = DayBaseStatus | "day_off";
export type CalendarView = "month" | "week";

export interface CalendarDayDto {
  readonly date: string;
  /** 1 = Thứ Hai … 7 = Chủ Nhật. */
  readonly weekday: number;
  /** `null` = ngày tương lai (không đọc Jira). */
  readonly totalSeconds: number | null;
  readonly dayOff: boolean;
  /** Trạng thái khi không xét ngày nghỉ: không đổi khi bấm Nghỉ. */
  readonly baseStatus: DayBaseStatus;
  readonly status: DayStatus;
}

export interface CalendarWeekDto {
  readonly from: string;
  readonly to: string;
  readonly totalSeconds: number | null;
}

export interface WorklogCalendarDto {
  readonly view: CalendarView;
  readonly from: string;
  readonly to: string;
  readonly today: string;
  readonly maxDate: string;
  /** `null` khi cả kỳ ở tương lai (không gọi Jira). */
  readonly read: { readonly readAt: string; readonly readTime: string } | null;
  readonly totalSeconds: number | null;
  readonly weeks: readonly CalendarWeekDto[];
  readonly days: readonly CalendarDayDto[];
}

export type CalendarConnectionReason = "unset" | "not_connected" | "needs_reentry";

/** Kết quả một lần đọc lịch (dữ liệu của query): không bao giờ ném. */
export type CalendarRead =
  | { readonly kind: "ok"; readonly calendar: WorklogCalendarDto }
  | { readonly kind: "invalid_period"; readonly today: string; readonly maxDate: string }
  | { readonly kind: "connection"; readonly reason: CalendarConnectionReason }
  /** `today`/`maxDate` của 422 (GATE 2): `null` khi không có (lỗi mạng, phản hồi sai dạng). */
  | { readonly kind: "failed"; readonly failure: DayReadFailure; readonly today: string | null; readonly maxDate: string | null };

/** `?month=` / `?week=` của trang, chuỗi nguyên văn (server quyết đúng/sai). */
export interface CalendarQuery {
  readonly month?: string;
  readonly week?: string;
}

/** Chế độ theo URL: có `week` → tuần, khác → tháng (mục UI: `data-view` luôn có). */
export function urlViewOf(query: CalendarQuery): CalendarView {
  return query.week === undefined ? "month" : "week";
}

/** Không có bí mật trong key (chỉ chuỗi kỳ của URL). Vắng tham số = tháng của hôm nay theo server. */
export const worklogCalendarQueryKey = (query: CalendarQuery) =>
  ["worklog-assistant", "calendar", query.month ?? query.week ?? "current", urlViewOf(query)] as const;

const CALENDAR_PATH = "/api/worklog-assistant/calendar";
const DAYS_OFF_PATH = "/api/worklog-assistant/days-off";

/** URL của API cho tham số của trang: gửi nguyên văn (cả hai khi URL có cả hai, server trả `invalid_input`). */
export function worklogCalendarUrl(query: CalendarQuery): string {
  const parts: string[] = [];
  if (query.month !== undefined) parts.push(`month=${encodeURIComponent(query.month)}`);
  if (query.week !== undefined) parts.push(`week=${encodeURIComponent(query.week)}`);
  return parts.length === 0 ? CALENDAR_PATH : `${CALENDAR_PATH}?${parts.join("&")}`;
}

const HM_RE = /^\d{2}:\d{2}$/;
const BASE: readonly string[] = ["weekend", "future", "today", "short", "ok"];
const STATUS: readonly string[] = [...BASE, "day_off"];
const APP_ERROR: CalendarRead = { kind: "failed", failure: { kind: "app_error" }, today: null, maxDate: null };

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isSecondsOrNull = (x: unknown): x is number | null => x === null || (typeof x === "number" && Number.isInteger(x) && x >= 0);
const isDay = (x: unknown): x is string => typeof x === "string" && isCalendarDay(x);

function parseDay(json: unknown): CalendarDayDto | null {
  if (!isObject(json)) return null;
  const { date, weekday, totalSeconds, dayOff, baseStatus, status } = json;
  if (!isDay(date) || typeof weekday !== "number" || !Number.isInteger(weekday) || weekday < 1 || weekday > 7) return null;
  if (!isSecondsOrNull(totalSeconds) || typeof dayOff !== "boolean") return null;
  if (typeof baseStatus !== "string" || !BASE.includes(baseStatus) || typeof status !== "string" || !STATUS.includes(status)) return null;
  return { date, weekday, totalSeconds, dayOff, baseStatus: baseStatus as DayBaseStatus, status: status as DayStatus };
}

function parseWeek(json: unknown): CalendarWeekDto | null {
  if (!isObject(json)) return null;
  const { from, to, totalSeconds } = json;
  return isDay(from) && isDay(to) && isSecondsOrNull(totalSeconds) ? { from, to, totalSeconds } : null;
}

function parseList<T>(json: unknown, one: (x: unknown) => T | null): T[] | null {
  if (!Array.isArray(json)) return null;
  const out: T[] = [];
  for (const x of json) {
    const v = one(x);
    if (v === null) return null;
    out.push(v);
  }
  return out;
}

/** JSON thô của 200 → `WorklogCalendarDto` (chỉ giữ các trường đã biết); sai dạng → `null`. */
export function parseWorklogCalendar(json: unknown): WorklogCalendarDto | null {
  if (!isObject(json)) return null;
  const { view, from, to, today, maxDate, read, totalSeconds } = json;
  if ((view !== "month" && view !== "week") || !isDay(from) || !isDay(to) || !isDay(today) || !isDay(maxDate)) return null;
  if (!isSecondsOrNull(totalSeconds)) return null;
  let parsedRead: WorklogCalendarDto["read"] = null;
  if (read !== null) {
    if (!isObject(read) || typeof read.readAt !== "string" || typeof read.readTime !== "string" || !HM_RE.test(read.readTime)) return null;
    parsedRead = { readAt: read.readAt, readTime: read.readTime };
  }
  const weeks = parseList(json.weeks, parseWeek);
  const days = parseList(json.days, parseDay);
  if (weeks === null || days === null) return null;
  return { view, from, to, today, maxDate, read: parsedRead, totalSeconds, weeks, days };
}

/** Ánh xạ phản hồi (status + JSON; `null` = lỗi mạng) → `CalendarRead` (thuần, có test). */
export function calendarReadOf(r: { readonly status: number; readonly json: unknown } | null): CalendarRead {
  if (r === null) return APP_ERROR;
  const body = isObject(r.json) ? r.json : null;
  const error = body !== null && typeof body.error === "string" ? body.error : null;
  if (r.status === 200) {
    const calendar = parseWorklogCalendar(r.json);
    return calendar === null ? APP_ERROR : { kind: "ok", calendar };
  }
  if (r.status === 400 && error === "invalid_period" && body !== null && isDay(body.today) && isDay(body.maxDate)) {
    return { kind: "invalid_period", today: body.today, maxDate: body.maxDate };
  }
  if (r.status === 409) {
    if (error === "jira_url_not_set") return { kind: "connection", reason: "unset" };
    if (error === "not_connected" || error === "needs_reentry") return { kind: "connection", reason: error };
    return APP_ERROR;
  }
  if (r.status === 422 && error === "jira_read_failed" && body !== null) {
    const read = readFailureOf(body.read);
    if (read.kind === "connection") return { kind: "connection", reason: read.reason };
    if (read.kind !== "failed") return APP_ERROR;
    const known = isDay(body.today) && isDay(body.maxDate);
    return { kind: "failed", failure: read.failure, today: known ? (body.today as string) : null, maxDate: known ? (body.maxDate as string) : null };
  }
  return APP_ERROR;
}

/**
 * Một lần đọc lịch (mỗi lần gọi là tối đa một lần server đọc Jira; kỳ toàn tương lai thì không lần nào). Không ném, trừ khi bị huỷ
 * (`signal`). `cache: "no-store"` để trình duyệt không trả bản cũ.
 */
export async function fetchWorklogCalendar(query: CalendarQuery, signal?: AbortSignal): Promise<CalendarRead> {
  let res: Response;
  try {
    res = await fetch(worklogCalendarUrl(query), { headers: { accept: "application/json" }, cache: "no-store", ...(signal ? { signal } : {}) });
  } catch (e) {
    if (signal?.aborted) throw e;
    return APP_ERROR;
  }
  return calendarReadOf({ status: res.status, json: await res.json().catch(() => null) });
}

export interface DayOffSaved {
  readonly date: string;
  readonly dayOff: boolean;
}

/** `200 { date, dayOff }` của `PUT`/`DELETE …/days-off/:date` → kết quả; khác → `null`. */
export function dayOffSavedOf(r: { readonly status: number; readonly json: unknown } | null): DayOffSaved | null {
  if (r === null || r.status !== 200 || !isObject(r.json)) return null;
  const { date, dayOff } = r.json;
  return isDay(date) && typeof dayOff === "boolean" ? { date, dayOff } : null;
}

/** Đánh dấu (`PUT`) / bỏ (`DELETE`) ngày nghỉ của chính mình. Không gọi Jira. Thân `{}` + JSON như mọi lời gọi ghi. Ném khi không thành công. */
export async function saveDayOff(date: string, dayOff: boolean): Promise<DayOffSaved> {
  let saved: DayOffSaved | null = null;
  try {
    const res = await fetch(`${DAYS_OFF_PATH}/${encodeURIComponent(date)}`, {
      method: dayOff ? "PUT" : "DELETE",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: "{}",
    });
    saved = dayOffSavedOf({ status: res.status, json: await res.json().catch(() => null) });
  } catch {
    saved = null;
  }
  if (saved === null || saved.date !== date || saved.dayOff !== dayOff) throw new Error("day off not saved");
  return saved;
}
