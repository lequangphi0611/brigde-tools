import { NO_TIMINGS, SLOW_MARKS_MS, type SpeedTotals } from "./speed.ts";

/** Bốn ngưỡng nghẽn admin chỉnh được (226, epic app-operations mục 4). Mặc định do user chốt. */
export interface SpeedThresholds {
  /** Request chậm hơn chừng này là chậm; phải là một mốc của `SLOW_MARKS_MS`, vì số đo chỉ đếm theo các mốc đó. */
  readonly slowMs: number;
  readonly slowPercent: number;
  readonly failedPercent: number;
  readonly waitMinutes: number;
}

export const DEFAULT_SPEED_THRESHOLDS: SpeedThresholds = { slowMs: 2_000, slowPercent: 5, failedPercent: 5, waitMinutes: 15 };
/** Khoảng cho phép, gồm cả hai đầu. Thời gian chờ được đo mỗi 5 phút nên mốc nhỏ hơn không có nghĩa. */
export const SPEED_THRESHOLD_LIMITS = { slowPercent: { min: 1, max: 50 }, failedPercent: { min: 1, max: 50 }, waitMinutes: { min: 5, max: 240 } } as const;

/** Ít hơn chừng này thì tỷ lệ chưa nói lên gì: vài request đầu ngày, hay một lần quét hỏng, đã vượt 5%. */
export const MIN_SLOW_REQUESTS = 10;
export const MIN_FAILED_CALLS = 3;

/** Bốn ngưỡng từ dữ liệu ngoài: đủ bốn số hợp lệ, không trường thừa; khác → `null`. */
export function parseSpeedThresholds(raw: unknown): SpeedThresholds | null {
  if (typeof raw !== "object" || raw === null || Object.keys(raw).length !== 4) return null;
  const { slowMs, slowPercent, failedPercent, waitMinutes } = raw as Partial<Record<keyof SpeedThresholds, unknown>>;
  const within = (n: unknown, { min, max }: { readonly min: number; readonly max: number }): n is number => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
  const isMark = (n: unknown): n is number => (SLOW_MARKS_MS as readonly unknown[]).includes(n);
  const { slowPercent: slow, failedPercent: failed, waitMinutes: wait } = SPEED_THRESHOLD_LIMITS;
  return isMark(slowMs) && within(slowPercent, slow) && within(failedPercent, failed) && within(waitMinutes, wait) ? { slowMs, slowPercent, failedPercent, waitMinutes } : null;
}

export const addTotals = (a: SpeedTotals, b: SpeedTotals): SpeedTotals => ({
  count: a.count + b.count,
  failed: a.failed + b.failed,
  limited: a.limited + b.limited,
  totalMs: a.totalMs + b.totalMs,
  maxMs: Math.max(a.maxMs, b.maxMs),
  slower: a.slower.map((n, i) => n + b.slower[i]!),
});
export const sumTotals = (rows: readonly SpeedTotals[]): SpeedTotals => rows.reduce(addTotals, NO_TIMINGS);

/** Số lần chậm hơn mốc `slowMs`. */
export const slowCount = (t: SpeedTotals, slowMs: number): number => t.slower[(SLOW_MARKS_MS as readonly number[]).indexOf(slowMs)] ?? 0;
/** Phần trăm, một chữ số lẻ; `null` khi không có lần nào. Chỉ để hiện: xét vượt ngưỡng thì dùng số đếm. */
export const percentOf = (part: number, total: number): number | null => (total === 0 ? null : Math.round((part / total) * 1_000) / 10);
export const averageMsOf = (t: SpeedTotals): number | null => (t.count === 0 ? null : Math.round(t.totalMs / t.count));

const exceeds = (part: number, total: number, percent: number): boolean => part * 100 > percent * total;
/** App hay một route vượt ngưỡng: quá `slowPercent` request chậm, và đủ `MIN_SLOW_REQUESTS`. */
export const isSlowOver = (t: SpeedTotals, { slowMs, slowPercent }: SpeedThresholds): boolean => slowCount(t, slowMs) >= MIN_SLOW_REQUESTS && exceeds(slowCount(t, slowMs), t.count, slowPercent);
/** Hệ ngoài vượt ngưỡng: quá `failedPercent` lần gọi hỏng, và đủ `MIN_FAILED_CALLS`. */
export const isFailedOver = (t: SpeedTotals, { failedPercent }: SpeedThresholds): boolean => t.failed >= MIN_FAILED_CALLS && exceeds(t.failed, t.count, failedPercent);
/** Từ nửa số lần gọi không được, kể cả bị bảo gọi chậm lại: key AI hết hạn mức thì lần nào cũng vậy mà tỷ lệ hỏng vẫn là 0. */
export const isMostlyDown = ({ count, failed, limited }: Pick<SpeedTotals, "count" | "failed" | "limited">): boolean => count > 0 && (failed + limited) * 2 >= count;
export const isWaitOver = (waitedMs: number | null, { waitMinutes }: SpeedThresholds): boolean => waitedMs !== null && waitedMs > waitMinutes * 60_000;

/** Số đo của một khoảng, và lúc khoảng đó bắt đầu (ISO UTC); `null` là cả ngày. */
export interface CallWindow {
  readonly from: string | null;
  readonly totals: SpeedTotals;
}

/**
 * Khoảng nói lên một hệ ngoài lúc này: giờ đang chạy nếu riêng nó đã vượt ngưỡng hoặc phần lớn lần gọi không được, để giờ trước chạy tốt không che sự cố vừa bắt đầu; không thì cộng
 * giờ tròn liền trước, vì đầu giờ chưa có gì để nói.
 */
export function windowNow(previous: CallWindow, current: CallWindow, thresholds: SpeedThresholds): CallWindow {
  const { failed, limited } = current.totals;
  const down = failed + limited >= MIN_FAILED_CALLS && isMostlyDown(current.totals);
  return down || isFailedOver(current.totals, thresholds) ? current : { from: previous.from, totals: addTotals(previous.totals, current.totals) };
}

/**
 * Khoảng tệ nhất trong một ngày: tỷ lệ hỏng cao nhất trong các khoảng đủ `MIN_FAILED_CALLS`, vì trung bình cả ngày làm chìm một giờ hỏng hẳn. Cả ngày
 * cũng là một khoảng: hệ được gọi thưa thì không giờ nào đủ, hoặc chỉ có một giờ đủ mà tỷ lệ thấp. `null` khi không khoảng nào đủ.
 */
export function worstWindow(windows: readonly CallWindow[], day: SpeedTotals): CallWindow | null {
  const ratio = (w: CallWindow): number => w.totals.failed / w.totals.count;
  const enough = [...windows, { from: null, totals: day }].filter((w) => w.totals.failed >= MIN_FAILED_CALLS);
  return enough.length === 0 ? null : enough.reduce((worst, w) => (ratio(w) > ratio(worst) ? w : worst));
}

/** Trung vị; `null` khi không có số nào. */
export function medianOf(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}
