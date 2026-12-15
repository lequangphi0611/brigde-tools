import { addVnDays, parseVnDate, VN_DATE_MIN, vnDaysBetween, type VnDate, type VnDateRange } from "./vn-date.ts";

/**
 * Lịch worklog tuần/tháng (091 D-1, D-3). Hàm thuần trên ngày VN của 090 (`VnDate`, UTC+7 cố định): không `Date.now`, không `Intl`,
 * không múi giờ tiến trình. "Hôm nay" luôn là tham số (application lấy từ `Clock`).
 */

/** Kỳ lịch xem được tới hôm nay + 366 ngày (091 Câu hỏi 6); ngày nghỉ cũng đánh dấu được tới mốc này. */
export const CALENDAR_MAX_AHEAD_DAYS = 366;
/** Ngưỡng ngày thiếu: dưới 7 giờ (091 D-3). Đúng 7h là đủ. */
export const SHORT_DAY_THRESHOLD_SECONDS = 25_200;

/** Thứ trong tuần: 1 = Thứ Hai … 7 = Chủ Nhật. */
export type VnWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type CalendarView = "month" | "week";

/** Kỳ hiển thị của lịch: một tháng (28–31 ngày) hoặc một tuần Thứ Hai … Chủ Nhật (091 D-1). */
export interface CalendarPeriod {
  readonly view: CalendarView;
  readonly from: VnDate;
  readonly to: VnDate;
}

/** Trạng thái ngày khi không xét ngày nghỉ (091 D-3). */
export type DayBaseStatus = "weekend" | "future" | "today" | "short" | "ok";
/** Trạng thái hiển thị: ngày nghỉ thắng mọi trạng thái trừ T7/CN. */
export type DayStatus = DayBaseStatus | "day_off";

export interface CalendarDay {
  readonly date: VnDate;
  readonly weekday: VnWeekday;
  /** `null` khi ngày sau hôm nay (không đọc Jira). */
  readonly totalSeconds: number | null;
  readonly dayOff: boolean;
  readonly baseStatus: DayBaseStatus;
  readonly status: DayStatus;
}

/** Một hàng tuần T2–CN cắt theo kỳ (chế độ tháng: chỉ phần trong tháng). */
export interface CalendarWeek {
  readonly from: VnDate;
  readonly to: VnDate;
  /** Tổng các ngày ≤ hôm nay của phần giao; `null` khi cả phần giao ở tương lai. */
  readonly totalSeconds: number | null;
}

export interface WorklogCalendar {
  readonly days: readonly CalendarDay[];
  readonly weeks: readonly CalendarWeek[];
  /** Tổng các ngày ≤ hôm nay của kỳ; `null` khi cả kỳ ở tương lai. */
  readonly totalSeconds: number | null;
}

/** Thứ Hai làm mốc đếm (2000-01-01 là thứ Bảy). */
const MONDAY_ANCHOR = "2000-01-03" as VnDate;
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Thứ trong tuần của ngày lịch (đếm ngày từ một Thứ Hai mốc, không phụ thuộc múi giờ). */
export function vnWeekdayOf(date: VnDate): VnWeekday {
  const n = vnDaysBetween(MONDAY_ANCHOR, date);
  return ((((n % 7) + 7) % 7) + 1) as VnWeekday;
}

/** Ngày làm việc: Thứ Hai … Thứ Sáu (091 D-1). */
export function isWorkday(date: VnDate): boolean {
  return vnWeekdayOf(date) <= 5;
}

/** Ngày xa nhất xem/đánh dấu được: hôm nay + 366. */
export function calendarMaxDateOf(today: VnDate): VnDate {
  return addVnDays(today, CALENDAR_MAX_AHEAD_DAYS);
}

/** Tháng `YYYY-MM` (tháng 01–12, đúng dạng); ngày 1 phải ≥ 2000-01-01. Sai → `null`. */
export function parseCalendarMonth(raw: string): { readonly year: number; readonly month: number } | null {
  const m = MONTH.exec(raw);
  if (!m) return null;
  return parseVnDate(`${raw}-01`) === null ? null : { year: Number(m[1]), month: Number(m[2]) };
}

const isLeap = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const daysInMonth = (y: number, m: number): number => (m === 2 ? (isLeap(y) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31);

/** Kỳ tháng: ngày 1 … ngày cuối. Tháng sai dạng hoặc trước 2000-01 → `null` (chưa xét `maxDate`). */
export function monthPeriodOf(raw: string): CalendarPeriod | null {
  const parsed = parseCalendarMonth(raw);
  if (parsed === null) return null;
  const from = `${raw}-01` as VnDate;
  return { view: "month", from, to: addVnDays(from, daysInMonth(parsed.year, parsed.month) - 1) };
}

/** Kỳ tuần: Thứ Hai … Chủ Nhật chứa `date` (có thể vắt hai tháng, hai năm; Thứ Hai có thể trước 2000-01-01). */
export function weekPeriodOf(date: VnDate): CalendarPeriod {
  const from = addVnDays(date, 1 - vnWeekdayOf(date));
  return { view: "week", from, to: addVnDays(from, 6) };
}

/** Tháng `YYYY-MM` của một ngày. */
export function monthOf(date: VnDate): string {
  return date.slice(0, 7);
}

/** Kỳ hợp lệ: `from ≥ 2000-01-01` và `from ≤ hôm nay + 366` (091 D-1). */
function inViewableRange(period: CalendarPeriod, today: VnDate): boolean {
  return period.from >= VN_DATE_MIN && period.from <= calendarMaxDateOf(today);
}

/**
 * Kỳ từ query (091 D-5): `{ month }` → tháng; `{ week }` → tuần chứa ngày đó; `{}` → tháng của hôm nay. Sai dạng, không có thật hoặc
 * ngoài `[2000-01-01, hôm nay + 366]` → `null` (`invalid_period`). Query có cả hai khoá bị route từ chối trước (`invalid_input`).
 */
export function calendarPeriodOf(query: { readonly month?: string; readonly week?: string }, today: VnDate): CalendarPeriod | null {
  let period: CalendarPeriod | null;
  if (query.week !== undefined) {
    const date = parseVnDate(query.week);
    period = date === null ? null : weekPeriodOf(date);
  } else {
    period = monthPeriodOf(query.month ?? monthOf(today));
  }
  return period !== null && inViewableRange(period, today) ? period : null;
}

/** Phần đọc Jira của kỳ: `[from, min(to, today)]`; cả kỳ ở tương lai → `null` (không gọi Jira). Luôn ≤ 31 ngày. */
export function readableRangeOf(period: CalendarPeriod, today: VnDate): VnDateRange | null {
  if (period.from > today) return null;
  return { from: period.from, to: period.to < today ? period.to : today };
}

/** Trạng thái ngày khi không xét ngày nghỉ (091 D-3), theo thứ tự: T7/CN, tương lai, hôm nay, < 7h, còn lại. */
export function baseStatusOf(date: VnDate, today: VnDate, totalSeconds: number | null): DayBaseStatus {
  if (!isWorkday(date)) return "weekend";
  if (date > today) return "future";
  if (date === today) return "today";
  return (totalSeconds ?? 0) < SHORT_DAY_THRESHOLD_SECONDS ? "short" : "ok";
}

/** Trạng thái hiển thị: ngày nghỉ thắng mọi trạng thái trừ `weekend` (091 D-3). */
export function dayStatusOf(baseStatus: DayBaseStatus, dayOff: boolean): DayStatus {
  return dayOff && baseStatus !== "weekend" ? "day_off" : baseStatus;
}

/**
 * Lịch của một kỳ (091 D-3): mỗi ngày của kỳ một phần tử; tuần T2–CN cắt theo kỳ; tổng chỉ cộng ngày ≤ hôm nay. Ngày ≤ hôm nay không
 * có trong `dayTotals` tính 0; ngày tương lai luôn `null` (kể cả khi có trong `dayTotals`). `daysOff`: ngày nghỉ của chính người xem.
 */
export function calendarOf(
  period: CalendarPeriod,
  today: VnDate,
  dayTotals: ReadonlyMap<VnDate, number>,
  daysOff: Iterable<VnDate>,
): WorklogCalendar {
  const off = new Set<string>(daysOff);
  const days: CalendarDay[] = [];
  for (let date = period.from; date <= period.to; date = addVnDays(date, 1)) {
    const totalSeconds = date > today ? null : (dayTotals.get(date) ?? 0);
    const dayOff = off.has(date);
    const baseStatus = baseStatusOf(date, today, totalSeconds);
    days.push({ date, weekday: vnWeekdayOf(date), totalSeconds, dayOff, baseStatus, status: dayStatusOf(baseStatus, dayOff) });
  }

  const weeks: CalendarWeek[] = [];
  for (const day of days) {
    const last = weeks[weeks.length - 1];
    if (last === undefined || day.weekday === 1) weeks.push({ from: day.date, to: day.date, totalSeconds: sumOrNull(day.totalSeconds, null) });
    else weeks[weeks.length - 1] = { from: last.from, to: day.date, totalSeconds: sumOrNull(day.totalSeconds, last.totalSeconds) };
  }

  const totalSeconds = days.reduce<number | null>((sum, d) => sumOrNull(d.totalSeconds, sum), null);
  return { days, weeks, totalSeconds };
}

/** Cộng hai tổng có thể `null` (`null` = chưa có ngày ≤ hôm nay). */
function sumOrNull(a: number | null, b: number | null): number | null {
  return a === null ? b : (b ?? 0) + a;
}
