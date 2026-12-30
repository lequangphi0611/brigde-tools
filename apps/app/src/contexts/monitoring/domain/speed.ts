import { addVnDays, vnDateOf, vnDayBounds, type VnDate } from "../../../shared/vn-date.ts";

/**
 * Thứ được đo thời gian (222): `request` app xử lý một route, không gồm lúc chờ hệ ngoài; `external` một lần gọi hệ ngoài; `wait` một việc phải chờ
 * tới lượt (job dịch trong hàng đợi, hoặc cả app đứng).
 */
export type SpeedKind = "request" | "external" | "wait";

/** Một chuỗi số đo. Không có người dùng: tốc độ không gắn với ai. */
export interface SpeedSeries {
  readonly kind: SpeedKind;
  /** Id tool, dữ liệu mờ với context này. */
  readonly tool: string;
  /** Đường khai báo của route, tên hệ ngoài, hoặc tên hàng chờ. */
  readonly name: string;
}

export type SpeedOutcome = "ok" | "failed" | "limited";

/** Một lần đo. */
export interface Timing extends SpeedSeries {
  readonly ms: number;
  readonly outcome: SpeedOutcome;
}

/** Các mốc đếm số lần chậm hơn. Ngưỡng "chậm" admin chỉnh được phải là một trong các mốc này. */
export const SLOW_MARKS_MS = [1_000, 2_000, 3_000, 5_000, 10_000] as const;

/** Số đo gộp của một chuỗi trong một khoảng. */
export interface SpeedTotals {
  /** Số lần, gồm cả `failed` và `limited`. */
  readonly count: number;
  readonly failed: number;
  readonly limited: number;
  readonly totalMs: number;
  readonly maxMs: number;
  /** Số lần chậm hơn từng mốc của `SLOW_MARKS_MS`, cùng thứ tự. */
  readonly slower: readonly number[];
}

/** Số đo một giờ; `hour` là đầu giờ, ISO UTC. */
export interface SpeedHour extends SpeedSeries, SpeedTotals {
  readonly hour: string;
}
/** Số đo một ngày VN. */
export interface SpeedDay extends SpeedSeries, SpeedTotals {
  readonly day: VnDate;
}

/** Số ngày giữ số theo giờ và theo ngày (epic app-operations mục 4). */
export const SPEED_HOUR_RETENTION_DAYS = 30;
export const SPEED_DAY_RETENTION_DAYS = 365;
/** Dài hơn thế này thì là máy đã ngủ giữa chừng, không phải chậm: mọi route và lần gọi hệ ngoài đều có hạn chờ ngắn hơn. */
export const MAX_BELIEVABLE_MS = 2 * 60 * 60_000;

export const oldestKeptSpeedHour = (today: VnDate): string => vnDayBounds(addVnDays(today, -SPEED_HOUR_RETENTION_DAYS)).start.toISOString();
export const oldestKeptSpeedDay = (today: VnDate): VnDate => addVnDays(today, -SPEED_DAY_RETENTION_DAYS);

/** Đầu giờ (ISO UTC) chứa thời điểm này. Giờ VN lệch UTC chẵn giờ nên cũng là đầu giờ VN. */
export function hourOf(instant: Date): string {
  const hour = new Date(instant);
  hour.setUTCMinutes(0, 0, 0);
  return hour.toISOString();
}
export const dayOfHour = (hour: string): VnDate => vnDateOf(new Date(hour));

export const NO_TIMINGS: SpeedTotals = { count: 0, failed: 0, limited: 0, totalMs: 0, maxMs: 0, slower: SLOW_MARKS_MS.map(() => 0) };

export function addTiming(t: SpeedTotals, ms: number, outcome: SpeedOutcome): SpeedTotals {
  return {
    count: t.count + 1,
    failed: t.failed + (outcome === "failed" ? 1 : 0),
    limited: t.limited + (outcome === "limited" ? 1 : 0),
    totalMs: t.totalMs + ms,
    maxMs: Math.max(t.maxMs, ms),
    slower: t.slower.map((n, i) => n + (ms > SLOW_MARKS_MS[i]! ? 1 : 0)),
  };
}

/** Nâng số lâu nhất mà không tính thêm lần nào: dùng cho việc còn đang chờ. */
export const raiseMax = (t: SpeedTotals, ms: number): SpeedTotals => ({ ...t, maxMs: Math.max(t.maxMs, ms) });
