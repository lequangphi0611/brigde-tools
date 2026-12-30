/** Lưới lỗi theo giờ của 7 ngày (225, khối "Lỗi hay xảy ra lúc nào"). */
import type { HourRowDto } from "./api.ts";
import { errorsCopy } from "./errors-copy.ts";
import { weekdayDay } from "./time-text.ts";

const copy = errorsCopy.hours;
/** Khoảng giờ luôn hiện; nới ra khi có lỗi ngoài khoảng. */
const FIRST_HOUR = 8;
const LAST_HOUR = 18;
/** Dưới ngần này lỗi thì không nói giờ nào nhiều. */
const PEAK_MIN_TOTAL = 10;
export const HOUR_LEVELS = 3;

export interface HoursView {
  readonly summary: string;
  readonly hours: readonly number[];
  readonly rows: readonly { readonly day: string; readonly label: string; readonly cells: readonly { readonly count: number; readonly level: number }[] }[];
  /** Mỗi ngày một câu cho trình đọc màn hình. */
  readonly sentences: readonly string[];
}

const sum = (numbers: readonly number[]): number => numbers.reduce((a, b) => a + b, 0);
const clock = (h: number): string => `${String(h).padStart(2, "0")}:00`;

function summaryOf(perHour: readonly number[]): string {
  const total = sum(perHour);
  let best = 0;
  let start = 0;
  for (let h = 0; h + 1 < perHour.length; h++) {
    const n = perHour[h]! + perHour[h + 1]!;
    // Bằng nhau thì lấy khoảng mà giờ đầu có lỗi.
    if (n > best || (n === best && perHour[start] === 0 && perHour[h]! > 0)) [best, start] = [n, h];
  }
  return total < PEAK_MIN_TOTAL || best * 2 < total ? copy.flat(total) : copy.peak(total, clock(start), clock(start + 2), best);
}

export function hoursView(days: readonly HourRowDto[]): HoursView {
  const perHour = Array.from({ length: 24 }, (_, h) => sum(days.map((d) => d.counts[h] ?? 0)));
  const used = perHour.flatMap((n, h) => (n > 0 ? [h] : []));
  const first = Math.min(FIRST_HOUR, ...used);
  const last = Math.max(LAST_HOUR, ...used);
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const max = Math.max(1, ...days.flatMap((d) => d.counts));
  return {
    summary: summaryOf(perHour),
    hours,
    rows: days.map((d) => ({
      day: d.day,
      label: weekdayDay(d.day),
      cells: hours.map((h) => ({ count: d.counts[h] ?? 0, level: Math.ceil((HOUR_LEVELS * (d.counts[h] ?? 0)) / max) })),
    })),
    sentences: days.map((d) => {
      const total = sum(d.counts);
      const list = d.counts.flatMap((n, h) => (n > 0 ? [copy.hour(h, n)] : [])).join(", ");
      return total === 0 ? copy.emptyDay(weekdayDay(d.day)) : copy.day(weekdayDay(d.day), total, list);
    }),
  };
}
