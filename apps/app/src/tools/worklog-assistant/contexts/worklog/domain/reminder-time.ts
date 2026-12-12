import { vnDateOf, vnDayBounds, type VnDate } from "./vn-date.ts";

/**
 * Giờ nhắc theo người và mốc nhắc đã tới (092 D-2). Hàm thuần: giờ VN cố định UTC+7 (qua `vn-date.ts`), không `Date.now`, không `Intl`,
 * không múi giờ tiến trình. "Bây giờ" luôn là tham số (application lấy từ `Clock`).
 */

/** Tối đa 5 giờ nhắc mỗi người (092 D-2). */
export const MAX_REMINDER_TIMES = 5;

/** Giờ nhắc `HH:mm` 24 giờ, giờ VN, `00:00`–`23:59` (VO). Dựng bằng `parseReminderTime`. */
export type ReminderTime = string & { readonly __brand: "ReminderTime" };

const TIME = /^([01][0-9]|2[0-3]):([0-5][0-9])$/;

/** Đúng `HH:mm` (hai chữ số giờ 00–23, hai chữ số phút 00–59, không giây); khác (kể cả không phải chuỗi) → `null`. */
export function parseReminderTime(raw: unknown): ReminderTime | null {
  return typeof raw === "string" && TIME.test(raw) ? (raw as ReminderTime) : null;
}

export type ReminderTimesResult =
  | { readonly ok: true; readonly times: readonly ReminderTime[] }
  | { readonly ok: false; readonly error: "invalid_time"; readonly index: number }
  | { readonly ok: false; readonly error: "duplicate_time" }
  | { readonly ok: false; readonly error: "too_many_times"; readonly max: typeof MAX_REMINDER_TIMES };

/**
 * Danh sách giờ nhắc mới (092 D-2), kiểm theo thứ tự: phần tử sai dạng đầu tiên → `invalid_time` kèm vị trí; trùng → `duplicate_time`;
 * nhiều hơn 5 → `too_many_times`. Hợp lệ → danh sách sắp tăng dần. Danh sách rỗng hợp lệ (tắt banner).
 */
export function reminderTimesOf(raw: readonly unknown[]): ReminderTimesResult {
  const times: ReminderTime[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const time = parseReminderTime(raw[index]);
    if (time === null) return { ok: false, error: "invalid_time", index };
    times.push(time);
  }
  if (new Set(times).size !== times.length) return { ok: false, error: "duplicate_time" };
  if (times.length > MAX_REMINDER_TIMES) return { ok: false, error: "too_many_times", max: MAX_REMINDER_TIMES };
  return { ok: true, times: [...times].sort() };
}

/** Mốc nhắc đã tới gần nhất hôm nay: giờ nhắc và thời điểm (ISO UTC) của mốc đó trong ngày VN của `now`. */
export interface DueReminder {
  readonly time: ReminderTime;
  readonly at: string;
}

/** Thời điểm (epoch ms) của giờ `time` trong ngày VN `date`. */
function instantOf(date: VnDate, time: ReminderTime): number {
  const [h, m] = time.split(":").map(Number) as [number, number];
  return vnDayBounds(date).start.getTime() + (h * 60 + m) * 60_000;
}

/**
 * Mốc nhắc đã tới (092 D-2): giờ lớn nhất `t` với `00:00 VN hôm nay + t ≤ now`; chưa tới mốc nào hôm nay hoặc không có giờ nhắc → `null`.
 * Sang 00:00 VN thì về `null` cho tới mốc đầu của ngày mới.
 */
export function dueReminderOf(times: readonly ReminderTime[], now: Date): DueReminder | null {
  const today = vnDateOf(now);
  let due: DueReminder | null = null;
  let dueAt = -Infinity;
  for (const time of times) {
    const at = instantOf(today, time);
    if (at <= now.getTime() && at > dueAt) {
      dueAt = at;
      due = { time, at: new Date(at).toISOString() };
    }
  }
  return due;
}
