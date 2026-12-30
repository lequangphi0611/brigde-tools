import { addDays, dayLabel, formatWorklogDuration, shortDate } from "../day/index.ts";
import { copy } from "./auto-log-copy.ts";

/**
 * Ngày giờ của "Tự log" (205): luôn theo giờ Việt Nam và theo `today`/`now` server gửi, không theo đồng hồ hay múi giờ của máy.
 */

const VN_OFFSET_MS = 7 * 60 * 60_000;

/** Ngày và giờ VN của một thời điểm ISO. */
export function vnParts(iso: string): { readonly date: string; readonly time: string } {
  const text = new Date(Date.parse(iso) + VN_OFFSET_MS).toISOString();
  return { date: text.slice(0, 10), time: text.slice(11, 16) };
}

/** 1 (T2) … 7 (CN). */
export const weekdayOf = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;

/** "10:00 mai", hoặc "10:00 T2 28/12" khi không phải ngày mai. */
export function shortWhen(at: string, today: string): string {
  const { date, time } = vnParts(at);
  return `${time} ${date === addDays(today, 1) ? copy.tomorrow : `${copy.shortDays[weekdayOf(date) - 1]} ${shortDate(date)}`}`;
}

/** "Thứ Ba, 29/12". */
export const dayName = (date: string): string => dayLabel(date).slice(0, -5);

/** "10:00 Thứ Tư, 30/12". */
export function longWhen(at: string): string {
  const { date, time } = vnParts(at);
  return `${time} ${dayName(date)}`;
}

/** "còn 20 giờ"; `null` khi đã tới giờ. Làm tròn xuống. */
export function remaining(at: string, now: string): string | null {
  const minutes = Math.floor((Date.parse(at) - Date.parse(now)) / 60_000);
  if (minutes < 1) return null;
  const t = copy.board.remaining;
  if (minutes < 60) return t.minutes(minutes);
  return minutes < 48 * 60 ? t.hours(Math.floor(minutes / 60)) : t.days(Math.floor(minutes / 1440));
}

export const minutesText = (minutes: number): string => formatWorklogDuration(minutes * 60);
