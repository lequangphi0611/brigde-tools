import { copyFlavorOf, type JiraFlavor } from "../../shared/jira-flavor.ts";
import type { DayConnectionReason, DayRead, DayReadFailure, MyWorklogDayDto } from "./api.ts";
import { copy } from "./day-copy.ts";

/**
 * Logic thuần của trang "Worklog theo ngày" (090 D-7). Ngày là chuỗi `YYYY-MM-DD` (ngày VN do server quyết); mọi phép tính trên ngày
 * dùng số học UTC trên chuỗi, không bao giờ dùng đồng hồ hay múi giờ của trình duyệt.
 */

/** Ngày nhỏ nhất xem được (Câu hỏi 8): "Ngày trước" vô hiệu ở đây. */
export const MIN_DAY = "2000-01-01";

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const p2 = (n: number): string => String(n).padStart(2, "0");

/** Chuỗi `YYYY-MM-DD` là một ngày có thật → mốc UTC 00:00 của nó (ms); không thì `null`. */
function utcMsOf(day: string): number | null {
  const m = DAY_RE.exec(day);
  if (m === null) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  // `setUTCFullYear` (không phải `Date.UTC`, vốn coi năm 0–99 là 1900+); so lại để loại ngày tràn (30/02 → 02/03).
  const back = new Date(0);
  back.setUTCFullYear(y, mo - 1, d);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return back.getTime();
}

/** Chuỗi là ngày có thật dạng `YYYY-MM-DD` (không kiểm khoảng: server quyết `invalid_date`). */
export function isCalendarDay(day: string): boolean {
  return utcMsOf(day) !== null;
}

/** Ngày cách `day` `n` ngày (số học UTC: qua cuối tháng, cuối năm, 29/02). `day` phải là ngày có thật. */
export function addDays(day: string, n: number): string {
  const ms = utcMsOf(day);
  if (ms === null) throw new TypeError("addDays: không phải ngày YYYY-MM-DD có thật");
  const d = new Date(ms + n * 86_400_000);
  return `${String(d.getUTCFullYear()).padStart(4, "0")}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
}

/** Ô chọn ngày đích (203, 204) nhận từ hôm nay lùi 30 ngày. */
export const PICKABLE_BACK_DAYS = 30;

export type RelativeDay = "today" | "yesterday";

/** `today` luôn là hôm nay của server. */
export function relativeDayOf(date: string, today: string): RelativeDay | null {
  return date === today ? "today" : date === addDays(today, -1) ? "yesterday" : null;
}

/** `DD/MM` từ `YYYY-MM-DD`. */
export const shortDate = (date: string): string => `${date.slice(8)}/${date.slice(5, 7)}`;

/** Nhãn ngày "<Thứ>, DD/MM/YYYY" (vd. "Thứ Sáu, 11/12/2026"). `day` phải là ngày có thật. */
export function dayLabel(day: string): string {
  const ms = utcMsOf(day);
  if (ms === null) throw new TypeError("dayLabel: không phải ngày YYYY-MM-DD có thật");
  const [y, m, d] = day.split("-");
  return `${copy.weekdays[new Date(ms).getUTCDay()]}, ${d}/${m}/${y}`;
}

/**
 * Thời lượng worklog (Câu hỏi 14): `"<h>h <m>m"`, bỏ phần bằng 0 trừ khi cả hai bằng 0 (`0h`, `45m`, `2h`, `1h 30m`); giây lẻ bỏ đi;
 * không quy đổi sang ngày như Jira (`25h`). Giá trị không hợp lệ (âm, không phải số) → `0h`.
 */
export function formatWorklogDuration(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds / 60) : 0;
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0 && m === 0) return "0h";
  if (m === 0) return `${h}h`;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

export type DayPageState = "loading" | "ready" | "empty" | DayConnectionReason | "error" | "invalid_date";

export interface DayView {
  readonly state: DayPageState;
  /** Kết quả đọc thành công đang hiện (ready/empty, kể cả khi đang Làm mới). */
  readonly day: MyWorklogDayDto | null;
  /** Đang Làm mới: giữ tổng/bảng cũ, nút "Đang làm mới…" (GATE 2 làm rõ 5). */
  readonly refreshing: boolean;
  /** Lỗi đọc (state `error`). */
  readonly failure: DayReadFailure | null;
}

/**
 * Trạng thái trang từ kết quả đọc gần nhất và việc đang đọc. Chưa có kết quả → `loading`; đang đọc lại sau một kết quả không thành công
 * (Thử lại) → `loading`; đang đọc lại sau một kết quả thành công (Làm mới) → giữ kết quả, `refreshing`. Ngày không có worklog → `empty`.
 */
export function dayView(read: DayRead | undefined, fetching: boolean): DayView {
  const none = { day: null, refreshing: false, failure: null };
  if (read === undefined) return { state: "loading", ...none };
  if (read.kind === "ok") return { state: read.day.worklogs.length === 0 ? "empty" : "ready", day: read.day, refreshing: fetching, failure: null };
  if (fetching) return { state: "loading", ...none };
  switch (read.kind) {
    case "invalid_date":
      return { state: "invalid_date", ...none };
    case "connection":
      return { state: read.reason, ...none };
    case "failed":
      return { state: "error", day: null, refreshing: false, failure: read.failure };
  }
}

/** `data-date` của trang: `date` của kết quả khi ready/empty, không thì `?date=` của URL, không có thì bỏ thuộc tính. */
export function dayPageDate(view: DayView, urlDate: string | undefined): string | undefined {
  return view.day?.date ?? urlDate;
}

export interface ErrorCopy {
  readonly title: string;
  readonly body: string;
}

/** Tiêu đề + thân của Notice lỗi theo `kind` (mục UI, bảng "Lỗi khi đọc"). */
export function errorCopyOf(failure: DayReadFailure): ErrorCopy {
  const e = copy.errors;
  switch (failure.kind) {
    case "forbidden":
    case "redirect":
    case "not_jira":
    case "too_large":
    case "too_many_worklogs":
    case "too_many_issues":
    case "incomplete":
    case "app_error":
      return e[failure.kind];
    case "http":
      if (failure.status === 404) return e.http404;
      if (failure.status === 400) return e.http400;
      if (failure.status === 429) return e.http429;
      return { title: e.httpTitle(failure.status), body: e.httpBody };
    case "unreachable":
      return { title: e.unreachableTitle, body: e.unreachable[failure.reason] };
  }
}

/** Thuộc tính dữ liệu của Notice lỗi: `data-status` chỉ cho `http`, `data-reason` chỉ cho `unreachable`. */
export function errorDataOf(failure: DayReadFailure): Readonly<Record<`data-${string}`, string>> {
  if (failure.kind === "http") return { "data-kind": "http", "data-status": String(failure.status) };
  if (failure.kind === "unreachable") return { "data-kind": "unreachable", "data-reason": failure.reason };
  return { "data-kind": failure.kind };
}

/**
 * Notice kết nối của trang ngày (`worklog-day-notice`): tiêu đề + thân theo lý do; `not_connected` theo Loại Jira (102: Cloud nói "email và
 * API token"; loại đang tải hay lỗi → câu Server). Câu `unset`, `needs_reentry` giữ nguyên.
 */
export function connectionNoticeOf(reason: DayConnectionReason, flavor: JiraFlavor | undefined): { readonly title: string; readonly body: string } {
  const c = copy.connection[reason];
  if (reason === "not_connected" && copyFlavorOf(flavor) === "cloud") return { title: c.title, body: copy.connection.notConnectedCloud };
  return { title: c.title, body: c.body };
}
