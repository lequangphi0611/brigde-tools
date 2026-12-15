import { copyFlavorOf, type JiraFlavor } from "../../shared/jira-flavor.ts";
import { addDays, dayLabel, errorCopyOf, formatWorklogDuration, isCalendarDay, MIN_DAY, type DayReadFailure, type ErrorCopy } from "../day/index.ts";
import { urlViewOf, type CalendarQuery, type CalendarRead, type CalendarView, type DayBaseStatus, type DayStatus, type WorklogCalendarDto } from "./api.ts";
import { copy } from "./calendar-copy.ts";

/**
 * Logic thuần của trang "Lịch worklog" (091 D-7, mục UI). Ngày là chuỗi `YYYY-MM-DD` (ngày VN do server quyết); mọi phép tính trên ngày
 * là số học UTC trên chuỗi (`addDays` của 090), không bao giờ dùng đồng hồ hay múi giờ của trình duyệt. "Hôm nay" và `maxDate` chỉ đến từ
 * response của server.
 */

export interface CalendarPeriod {
  readonly view: CalendarView;
  readonly from: string;
  readonly to: string;
}

/** Tham số search của một kỳ: `{}` = tháng của hôm nay (bỏ tham số). */
export type CalendarSearch = { readonly month: string } | { readonly week: string } | Record<string, never>;

const p2 = (n: number): string => String(n).padStart(2, "0");
const MONTH_RE = /^(\d{4})-(\d{2})$/;

/** Thứ trong tuần của ngày có thật: 1 = Thứ Hai … 7 = Chủ Nhật (getter UTC trên mốc 00:00 UTC của chuỗi). */
export function weekdayOf(day: string): number {
  if (!isCalendarDay(day)) throw new TypeError("weekdayOf: không phải ngày YYYY-MM-DD có thật");
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const at = new Date(0);
  at.setUTCFullYear(y, m - 1, d);
  const w = at.getUTCDay();
  return w === 0 ? 7 : w;
}

/** `YYYY-MM` của một ngày. */
export const monthOf = (day: string): string => day.slice(0, 7);

/** Chuỗi tháng `YYYY-MM` hợp lệ (tháng 01–12) → kỳ tháng; không thì `null`. */
export function monthPeriodOf(month: string): CalendarPeriod | null {
  const m = MONTH_RE.exec(month);
  if (m === null) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  const from = `${m[1]}-${m[2]}-01`;
  if (!isCalendarDay(from)) return null;
  const nextFirst = mo === 12 ? `${String(y + 1).padStart(4, "0")}-01-01` : `${m[1]}-${p2(mo + 1)}-01`;
  return { view: "month", from, to: addDays(nextFirst, -1) };
}

/** Tuần Thứ Hai … Chủ Nhật chứa `day` (có thể vắt hai tháng/hai năm). `day` phải là ngày có thật. */
export function weekPeriodOf(day: string): CalendarPeriod {
  const from = addDays(day, 1 - weekdayOf(day));
  return { view: "week", from, to: addDays(from, 6) };
}

/** Kỳ suy từ URL (chuỗi nguyên văn): `week` thắng `month`; sai dạng hoặc vắng → `null`. */
export function urlPeriodOf(query: CalendarQuery): CalendarPeriod | null {
  if (query.week !== undefined) return isCalendarDay(query.week) ? weekPeriodOf(query.week) : null;
  if (query.month !== undefined) return monthPeriodOf(query.month);
  return null;
}

const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const dmy = (day: string) => `${dm(day)}/${day.slice(0, 4)}`;

/** Nhãn kỳ: "Tháng 12/2026" (tháng không số 0 đầu); tuần "07/12 – 13/12/2026", vắt năm "28/12/2026 – 03/01/2027". */
export function periodLabel(period: CalendarPeriod): string {
  if (period.view === "month") return copy.monthLabel(Number(period.from.slice(5, 7)), period.from.slice(0, 4));
  return period.from.slice(0, 4) === period.to.slice(0, 4) ? `${dm(period.from)} – ${dmy(period.to)}` : `${dmy(period.from)} – ${dmy(period.to)}`;
}

/** Kỳ liền trước (`-1`) / liền sau (`+1`). */
export function stepPeriod(period: CalendarPeriod, dir: -1 | 1): CalendarPeriod {
  if (period.view === "week") return weekPeriodOf(addDays(period.from, 7 * dir));
  const anchor = dir === -1 ? addDays(period.from, -1) : addDays(period.to, 1);
  return monthPeriodOf(monthOf(anchor))!;
}

/** Tham số search để mở một kỳ. */
export function searchOf(period: CalendarPeriod): CalendarSearch {
  return period.view === "month" ? { month: monthOf(period.from) } : { week: period.from };
}

/** Ngày neo khi đổi chế độ (D-7): hôm nay nếu trong kỳ, `to` nếu kỳ đã qua, `from` nếu kỳ ở tương lai (chưa biết hôm nay → `from`). */
export function anchorOf(period: CalendarPeriod, today: string | null): string {
  if (today === null || today < period.from) return period.from;
  return today > period.to ? period.to : today;
}

/** Nút kỳ trước/sau: bật thì có search đích và `aria-label` "<Nút>: <nhãn kỳ đích>"; vô hiệu thì không có `aria-label`. */
export type PeriodStep = { readonly enabled: false } | { readonly enabled: true; readonly search: CalendarSearch; readonly ariaLabel: string };

export interface ViewButton {
  readonly pressed: boolean;
  readonly enabled: boolean;
  /** Đích khi bấm; `null` = nút đang chọn (bấm không làm gì). */
  readonly search: CalendarSearch | null;
}

export interface CalendarBarView {
  readonly view: CalendarView;
  readonly label: string;
  readonly text: { readonly prev: string; readonly next: string; readonly current: string };
  readonly prev: PeriodStep;
  readonly next: PeriodStep;
  readonly current: { readonly enabled: boolean; readonly search: CalendarSearch };
  readonly viewMonth: ViewButton;
  readonly viewWeek: ViewButton;
}

export interface CalendarBarInput {
  readonly query: CalendarQuery;
  /** Kỳ đang biết (của response khi ready, hoặc suy từ URL/`today` của 422), không biết thì `null`. */
  readonly period: CalendarPeriod | null;
  readonly today: string | null;
  readonly maxDate: string | null;
  /** Đang đọc (lần đầu, đổi kỳ, Làm mới, Thử lại): mọi nút kỳ và chế độ vô hiệu. */
  readonly reading: boolean;
}

const OFF = { enabled: false } as const;

/**
 * Luật thanh kỳ (mục UI "Luật thanh kỳ"). Kỳ trước vô hiệu khi `from` của nó < 01/01/2000; kỳ sau vô hiệu khi `from` của nó > `maxDate`;
 * "Tháng này"/"Tuần này" vô hiệu khi kỳ chứa hôm nay. Đang đọc hoặc chưa biết kỳ: mọi nút vô hiệu.
 */
export function calendarBar({ query, period, today, maxDate, reading }: CalendarBarInput): CalendarBarView {
  const view = period?.view ?? urlViewOf(query);
  const text = view === "month" ? copy.month : copy.week;
  if (period === null || reading) {
    const off: ViewButton = { pressed: false, enabled: false, search: null };
    return {
      view,
      label: period === null ? copy.unknownPeriod : periodLabel(period),
      text,
      prev: OFF,
      next: OFF,
      current: { enabled: false, search: {} },
      viewMonth: { ...off, pressed: view === "month" },
      viewWeek: { ...off, pressed: view === "week" },
    };
  }
  const step = (dir: -1 | 1, button: string): PeriodStep => {
    const target = stepPeriod(period, dir);
    const ok = dir === -1 ? target.from >= MIN_DAY : maxDate === null || target.from <= maxDate;
    return ok ? { enabled: true, search: searchOf(target), ariaLabel: copy.stepAria(button, periodLabel(target)) } : OFF;
  };
  const containsToday = today !== null && period.from <= today && today <= period.to;
  const current =
    view === "month"
      ? { enabled: !containsToday, search: {} as CalendarSearch }
      : { enabled: today !== null && !containsToday, search: today === null ? ({} as CalendarSearch) : { week: today } };
  const anchor = anchorOf(period, today);
  return {
    view,
    label: periodLabel(period),
    text,
    prev: step(-1, text.prev),
    next: step(1, text.next),
    current,
    viewMonth: { pressed: view === "month", enabled: true, search: view === "month" ? null : { month: monthOf(anchor) } },
    viewWeek: { pressed: view === "week", enabled: true, search: view === "week" ? null : { week: anchor } },
  };
}

export type CalendarPageState = "loading" | "ready" | "unset" | "not_connected" | "needs_reentry" | "error" | "invalid_period";

export interface CalendarPageView {
  readonly state: CalendarPageState;
  /** Lịch đang hiện (ready, kể cả khi đang Làm mới). */
  readonly calendar: WorklogCalendarDto | null;
  /** Đang Làm mới: giữ lưới cũ, nút "Đang làm mới…", thanh kỳ và mọi nút Nghỉ vô hiệu. */
  readonly refreshing: boolean;
  readonly failure: DayReadFailure | null;
  /** Hôm nay và `maxDate` của server khi biết (ready, 422, 400 `invalid_period`). */
  readonly today: string | null;
  readonly maxDate: string | null;
}

/**
 * Trạng thái trang từ kết quả đọc gần nhất và việc đang đọc (như 090): chưa có kết quả → `loading`; đang đọc lại sau một kết quả không
 * thành công (Thử lại) → `loading`; đang đọc lại sau một lịch (Làm mới) → giữ lịch, `refreshing`.
 */
export function calendarPageView(read: CalendarRead | undefined, fetching: boolean): CalendarPageView {
  const none = { calendar: null, refreshing: false, failure: null, today: null, maxDate: null };
  if (read === undefined) return { state: "loading", ...none };
  if (read.kind === "ok") {
    const { calendar } = read;
    return { state: "ready", calendar, refreshing: fetching, failure: null, today: calendar.today, maxDate: calendar.maxDate };
  }
  if (fetching) return { state: "loading", ...none };
  switch (read.kind) {
    case "invalid_period":
      return { state: "invalid_period", ...none, today: read.today, maxDate: read.maxDate };
    case "connection":
      return { state: read.reason, ...none };
    case "failed":
      return { state: "error", ...none, failure: read.failure, today: read.today, maxDate: read.maxDate };
  }
}

/** Kỳ cho thanh kỳ: của lịch khi ready; không thì từ URL, hoặc tháng/tuần của `today` (422) khi URL không có tham số. */
export function barPeriodOf(query: CalendarQuery, page: CalendarPageView): CalendarPeriod | null {
  const { calendar } = page;
  if (calendar !== null) return { view: calendar.view, from: calendar.from, to: calendar.to };
  const fromUrl = urlPeriodOf(query);
  if (fromUrl !== null || page.today === null || query.month !== undefined || query.week !== undefined) return fromUrl;
  return urlViewOf(query) === "month" ? monthPeriodOf(monthOf(page.today)) : weekPeriodOf(page.today);
}

/** Câu lỗi đọc: bảng của 090, trừ `too_many_issues` (câu của lịch: "trong kỳ này (kể cả một ngày trước và sau)"). */
export function calendarErrorCopyOf(failure: DayReadFailure): ErrorCopy {
  return failure.kind === "too_many_issues" ? copy.tooManyIssues : errorCopyOf(failure);
}

/**
 * Link "Xem theo tuần" (D-2): chỉ ở chế độ Tháng, với `too_many_issues` hoặc `unreachable timeout`, tới tuần của `min(to, today)`;
 * cần biết kỳ và hôm nay. Không có → `null`.
 */
export function weekFallbackOf(query: CalendarQuery, failure: DayReadFailure, period: CalendarPeriod | null, today: string | null): { readonly week: string } | null {
  if (urlViewOf(query) !== "month" || period === null || today === null) return null;
  const eligible = failure.kind === "too_many_issues" || (failure.kind === "unreachable" && failure.reason === "timeout");
  if (!eligible) return null;
  return { week: period.to < today ? period.to : today };
}

/** Trạng thái hiển thị của ngày (D-3, lặp đúng luật một dòng của server): nghỉ thắng mọi trạng thái trừ T7/CN. */
export function dayStatusOf(baseStatus: DayBaseStatus, dayOff: boolean): DayStatus {
  return dayOff && baseStatus !== "weekend" ? "day_off" : baseStatus;
}

/** Số ngày thiếu: đếm trạng thái `short` (không cộng giờ, không lặp luật 7h). */
export function shortCountOf(calendar: WorklogCalendarDto): number {
  return calendar.days.filter((d) => d.status === "short").length;
}

/** Lịch sau khi lưu ngày nghỉ thành công: chỉ ngày đó đổi (`dayOff`, `status`); tổng, tổng tuần, `read` giữ nguyên. */
export function withDayOff(calendar: WorklogCalendarDto, date: string, dayOff: boolean): WorklogCalendarDto {
  if (!calendar.days.some((d) => d.date === date)) return calendar;
  return {
    ...calendar,
    days: calendar.days.map((d) => (d.date === date ? { ...d, dayOff, status: dayStatusOf(d.baseStatus, dayOff) } : d)),
  };
}

/** Câu lỗi lưu ngày nghỉ: `dayOff` là giá trị định lưu (đánh dấu → "Không lưu được…", bỏ → "Không bỏ được…"). */
export function dayOffErrorText(date: string, dayOff: boolean): string {
  return dayOff ? copy.saveError.mark(dayLabel(date)) : copy.saveError.unmark(dayLabel(date));
}

export interface CalendarDayCell {
  readonly kind: "day";
  readonly date: string;
  readonly status: DayStatus;
  readonly dayOff: boolean;
  readonly seconds: number | null;
  /** "DD"; ngày 01 và ô đầu hàng ở chế độ Tuần là "DD/MM". */
  readonly dayNumber: string;
  readonly totalText: string | null;
  /** Nhãn trạng thái: khi ngày ≤ hôm nay (có tổng) hoặc ngày là Nghỉ. */
  readonly statusLabel: string | null;
  /** Link tới trang ngày: chỉ ngày ≤ hôm nay. */
  readonly link: { readonly date: string; readonly ariaLabel: string } | null;
  /** Nút ngày nghỉ: chỉ T2–T6. */
  readonly toggle: { readonly text: string; readonly ariaLabel: string } | null;
}

export type CalendarCell = CalendarDayCell | { readonly kind: "out"; readonly date: string };

export interface CalendarRow {
  /** `from` của tuần trong DTO (đã cắt theo kỳ). */
  readonly from: string;
  readonly totalSeconds: number | null;
  readonly totalText: string | null;
  readonly cells: readonly CalendarCell[];
}

/** Lưới: mỗi tuần của DTO một hàng T2–CN; ngày ngoài kỳ (chế độ Tháng) là ô trống. */
export function calendarRows(calendar: WorklogCalendarDto): CalendarRow[] {
  const byDate = new Map(calendar.days.map((d) => [d.date, d]));
  return calendar.weeks.map((w) => {
    const monday = addDays(w.from, 1 - weekdayOf(w.from));
    const cells = Array.from({ length: 7 }, (_, i): CalendarCell => {
      const date = addDays(monday, i);
      const day = byDate.get(date);
      if (day === undefined) return { kind: "out", date };
      const seconds = day.totalSeconds;
      const statusLabel = seconds !== null || day.status === "day_off" ? copy.status[day.status as keyof typeof copy.status] ?? null : null;
      const totalText = seconds === null ? null : formatWorklogDuration(seconds);
      const label = dayLabel(date);
      const toggleText = day.dayOff ? copy.undoDayOff : copy.dayOff;
      return {
        kind: "day",
        date,
        status: day.status,
        dayOff: day.dayOff,
        seconds,
        dayNumber: date.endsWith("-01") || (calendar.view === "week" && i === 0) ? dm(date) : date.slice(8, 10),
        totalText,
        statusLabel,
        link: seconds === null ? null : { date, ariaLabel: `${label}, ${totalText}, ${statusLabel}` },
        toggle: day.weekday <= 5 && date <= calendar.maxDate ? { text: toggleText, ariaLabel: `${toggleText}: ${label}` } : null,
      };
    });
    return { from: w.from, totalSeconds: w.totalSeconds, totalText: w.totalSeconds === null ? null : formatWorklogDuration(w.totalSeconds), cells };
  });
}

/** `maxDate` dạng "DD/MM/YYYY" cho câu "Kỳ không hợp lệ". */
export const ddmmyyyy = (day: string): string => dmy(day);

/** `?month=`/`?week=` đã qua `validateSearch` → chuỗi gửi server (số/boolean do bộ phân tích search đọc từ URL đổi lại thành chuỗi). */
export function calendarQueryOf(search: { readonly month?: string | number | boolean; readonly week?: string | number | boolean }): CalendarQuery {
  return {
    ...(search.month === undefined ? {} : { month: String(search.month) }),
    ...(search.week === undefined ? {} : { week: String(search.week) }),
  };
}

/**
 * Notice kết nối của trang lịch (`worklog-calendar-notice`): tiêu đề + thân theo lý do; `not_connected` theo Loại Jira (102: Cloud nói
 * "email và API token"; loại đang tải hay lỗi → câu Server). Câu `unset`, `needs_reentry` giữ nguyên.
 */
export function calendarConnectionNoticeOf(
  reason: "unset" | "not_connected" | "needs_reentry",
  flavor: JiraFlavor | undefined,
): { readonly title: string; readonly body: string } {
  const c = copy.connection[reason];
  if (reason === "not_connected" && copyFlavorOf(flavor) === "cloud") return { title: c.title, body: copy.connection.notConnectedCloud };
  return { title: c.title, body: c.body };
}
