import { parseReminderTime, type ReminderTime } from "./reminder-time.ts";
import { addVnDays, vnDateOf, vnDayBounds, type VnDate } from "./vn-date.ts";
import { isWorkday, vnWeekdayOf, type VnWeekday } from "./worklog-calendar.ts";

/**
 * Lịch tự log theo người (205, ADR-0077): mỗi thứ trong tuần có tối đa một giờ hẹn cho nháp của ngày đó. Giờ hẹn luôn tính lại từ lịch và ngày
 * nghỉ, không lưu theo ngày. Thuần: không I/O, không đồng hồ; "bây giờ" là tham số.
 */

/** Ngưỡng tự log (phút): giờ đã log trên Jira cộng dòng sạch phải đạt, tính cả đúng bằng. Khác ngưỡng ngày thiếu giờ (7h, cố định). */
export const AUTO_LOG_THRESHOLD = { defaultMinutes: 360, minMinutes: 30, maxMinutes: 720 } as const;

/** `same_day`: ngay ngày của nháp; `next_workday`: ngày T2–T6 đầu tiên sau đó mà người dùng không đánh dấu nghỉ. */
export const AUTO_LOG_WHENS = ["same_day", "next_workday"] as const;
export type AutoLogWhen = (typeof AUTO_LOG_WHENS)[number];

/** Giờ hẹn cho nháp của một thứ trong tuần. */
export interface AutoLogDay {
  readonly weekday: VnWeekday;
  readonly time: ReminderTime;
  readonly when: AutoLogWhen;
}

/** Lịch của một người. `days` tăng dần theo thứ; thứ không có mặt là không tự log. Đang tắt vẫn giữ `days` để bật lại. */
export interface AutoLogSchedule {
  readonly enabled: boolean;
  readonly days: readonly AutoLogDay[];
  readonly thresholdMinutes: number;
}

/** Điền sẵn khi chưa đặt lần nào (205 D-3). */
export const DEFAULT_AUTO_LOG_DAYS: readonly AutoLogDay[] = ([1, 2, 3, 4, 5] as const).map((weekday) => ({ weekday, time: "10:00" as ReminderTime, when: "next_workday" }));

/** Đầu vào thô của một thứ: `weekday`, `when` đã đúng miền (kiểm ở HTTP), `time` chưa kiểm. */
export interface AutoLogDayInput {
  readonly weekday: VnWeekday;
  readonly time: string;
  readonly when: AutoLogWhen;
}

export type AutoLogScheduleResult =
  | { readonly ok: true; readonly schedule: Omit<AutoLogSchedule, "enabled"> }
  | { readonly ok: false; readonly error: "invalid_time" | "duplicate_weekday"; readonly weekday: VnWeekday }
  | { readonly ok: false; readonly error: "no_days" }
  | { readonly ok: false; readonly error: "invalid_threshold"; readonly min: number; readonly max: number };

/** Kiểm giờ và ngưỡng người dùng gửi (205 AC-2, AC-4): ít nhất một thứ, mỗi thứ một lần, giờ `HH:mm`, ngưỡng 30–720 phút nguyên. */
export function autoLogScheduleOf(raw: { readonly days: readonly AutoLogDayInput[]; readonly thresholdMinutes: number }): AutoLogScheduleResult {
  const days = new Map<VnWeekday, AutoLogDay>();
  for (const { weekday, time: rawTime, when } of raw.days) {
    const time = parseReminderTime(rawTime);
    if (time === null) return { ok: false, error: "invalid_time", weekday };
    if (days.has(weekday)) return { ok: false, error: "duplicate_weekday", weekday };
    days.set(weekday, { weekday, time, when });
  }
  if (days.size === 0) return { ok: false, error: "no_days" };
  const { minMinutes: min, maxMinutes: max } = AUTO_LOG_THRESHOLD;
  if (!Number.isInteger(raw.thresholdMinutes) || raw.thresholdMinutes < min || raw.thresholdMinutes > max) return { ok: false, error: "invalid_threshold", min, max };
  return { ok: true, schedule: { days: [...days.values()].sort((a, b) => a.weekday - b.weekday), thresholdMinutes: raw.thresholdMinutes } };
}

/** Thời điểm của giờ `time` trong ngày VN `date`. */
function instantOf(date: VnDate, time: ReminderTime): Date {
  const [h, m] = time.split(":").map(Number) as [number, number];
  return new Date(vnDayBounds(date).start.getTime() + (h * 60 + m) * 60_000);
}

/** Ngày T2–T6 đầu tiên sau `date` không nằm trong `daysOff` (205 D-2). Luôn có: ngày nghỉ chỉ đánh dấu được tới hôm nay + 366. */
export function nextWorkdayOf(date: VnDate, daysOff: ReadonlySet<VnDate>): VnDate {
  let day = addVnDays(date, 1);
  while (!isWorkday(day) || daysOff.has(day)) day = addVnDays(day, 1);
  return day;
}

/** Giờ hẹn của nháp ngày `date` (205 AC-3), không xét đã qua hay chưa. Lịch tắt hoặc thứ đó không đặt giờ → `null`. */
export function autoLogAtOf(date: VnDate, schedule: AutoLogSchedule, daysOff: ReadonlySet<VnDate>): Date | null {
  if (!schedule.enabled) return null;
  const day = schedule.days.find((d) => d.weekday === vnWeekdayOf(date));
  if (day === undefined) return null;
  return instantOf(day.when === "same_day" ? date : nextWorkdayOf(date, daysOff), day.time);
}

/**
 * Giờ hẹn đã qua (205 AC-10): đúng giờ cũng là đã qua. Ngày đã qua giờ thì lần đổi lịch, đổi ngày nghỉ hay thêm dòng sau đó không làm nó tự log;
 * phân biệt với "tới hạn khi app tắt" là việc của mốc đã xét (`autoLogDueOf`, 206).
 */
export function isAutoLogPassed(at: Date, now: Date): boolean {
  return at.getTime() <= now.getTime();
}

/** Lần tự log kế tiếp: các ngày nháp cùng giờ hẹn sớm nhất còn ở phía trước. */
export interface NextAutoLog {
  readonly at: Date;
  readonly dates: readonly VnDate[];
}

/** Ngày nháp sớm nhất còn có thể tới hạn từ `today` trở đi: ngày làm việc không nghỉ gần nhất trước `today`. */
export function earliestOpenDate(today: VnDate, daysOff: ReadonlySet<VnDate>): VnDate {
  let day = addVnDays(today, -1);
  while (!isWorkday(day) || daysOff.has(day)) day = addVnDays(day, -1);
  return day;
}

/** Ngày nháp tới giờ hẹn. */
export interface AutoLogDue {
  readonly date: VnDate;
  readonly at: Date;
}

/**
 * Các ngày nháp có giờ hẹn trong `(after, until]`, ngày tăng dần (206, ADR-0077 mục 4). `after` = mốc đã xét của người đó, nên ngày đã qua giờ vì vừa
 * đổi lịch hay ngày nghỉ không bao giờ lọt vào đây.
 */
export function autoLogDueOf(schedule: AutoLogSchedule, daysOff: ReadonlySet<VnDate>, after: Date, until: Date): AutoLogDue[] {
  const out: AutoLogDue[] = [];
  if (!schedule.enabled || after.getTime() >= until.getTime()) return out;
  const last = vnDateOf(until); // giờ hẹn không bao giờ trước 00:00 của ngày nháp
  for (let date = earliestOpenDate(vnDateOf(after), daysOff); date <= last; date = addVnDays(date, 1)) {
    const at = autoLogAtOf(date, schedule, daysOff);
    if (at !== null && at.getTime() > after.getTime() && at.getTime() <= until.getTime()) out.push({ date, at });
  }
  return out;
}

/**
 * Lần tự log kế tiếp sau `now` (205 AC-2), kể cả cho ngày chưa có nháp. Không có thứ nào đặt giờ hoặc lịch tắt → `null`. `handled`: ngày đã xét
 * (206), không hứa chạy lại dù giờ mới còn ở phía trước.
 */
export function nextAutoLogOf(schedule: AutoLogSchedule, daysOff: ReadonlySet<VnDate>, now: Date, handled: ReadonlySet<VnDate> = new Set()): NextAutoLog | null {
  if (!schedule.enabled || schedule.days.length === 0) return null;
  let best: { at: Date; dates: VnDate[] } | null = null;
  // Giờ hẹn của ngày `d` không bao giờ trước 00:00 ngày `d`, nên dừng được khi `d` sau ngày của giờ sớm nhất tìm thấy.
  for (let d = earliestOpenDate(vnDateOf(now), daysOff); best === null || d <= vnDateOf(best.at); d = addVnDays(d, 1)) {
    const at = autoLogAtOf(d, schedule, daysOff);
    if (at === null || isAutoLogPassed(at, now) || handled.has(d)) continue;
    if (best === null || at.getTime() < best.at.getTime()) best = { at, dates: [d] };
    else if (at.getTime() === best.at.getTime()) best.dates.push(d);
  }
  return best;
}
