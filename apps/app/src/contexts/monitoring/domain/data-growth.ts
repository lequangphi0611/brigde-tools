import { vnDaysBetween, type VnDate } from "../../../shared/vn-date.ts";
import { DISK_LOOK_BYTES } from "./attention.ts";
import { medianOf } from "./bottleneck.ts";

/** Tốc độ tăng tính trên ngần này ngày gần nhất, và cũng quy ra ngần này ngày. */
export const GROWTH_DAYS = 30;
/** Mỗi đầu lấy trung vị của ngần này ngày: file ghi tạm của SQLite làm số của một ngày nhảy vài MB. */
const END_DAYS = 3;
/** Hai ngày đem so phải cách nhau ít nhất ngần này: số đo liền mạch thì là 14 ngày. Gần hơn thì một lần tăng nhỏ bị nhân lên quá nhiều. */
const MIN_APART_DAYS = 11;
/** Ổ đĩa còn dưới ngần này tháng thì cần lo. */
export const TIGHT_MONTHS = 12;

export interface SizeOfDay {
  readonly day: VnDate;
  readonly bytes: number;
}

export interface DataGrowth {
  readonly from: VnDate;
  readonly to: VnDate;
  /** Âm khi DB nhỏ đi. */
  readonly bytes: number;
  readonly perMonthBytes: number;
}

/** Tốc độ tăng của DB (228). `days` theo ngày tăng dần; `null` khi số đo chưa đủ để nói. */
export function growthOf(days: readonly SizeOfDay[]): DataGrowth | null {
  if (days.length < 2 * END_DAYS) return null;
  const endOf = (end: readonly SizeOfDay[]): SizeOfDay => ({ day: end[1]!.day, bytes: medianOf(end.map((d) => d.bytes))! });
  const before = endOf(days.slice(0, END_DAYS));
  const after = endOf(days.slice(-END_DAYS));
  const apart = vnDaysBetween(before.day, after.day);
  if (apart < MIN_APART_DAYS) return null;
  const bytes = after.bytes - before.bytes;
  return { from: before.day, to: after.day, bytes, perMonthBytes: Math.round((bytes / apart) * GROWTH_DAYS) };
}

/** Ổ đĩa còn đủ bao nhiêu tháng, tròn xuống; `null` khi không tính được hoặc DB không tăng. Mỗi bản sao lưu to bằng DB nên cũng tăng theo. */
export function monthsLeft(freeBytes: number | null, perMonthBytes: number | null, backupFiles: number): number | null {
  if (freeBytes === null) return null;
  if (freeBytes < DISK_LOOK_BYTES) return 0;
  if (perMonthBytes === null || perMonthBytes <= 0) return null;
  return Math.floor((freeBytes - DISK_LOOK_BYTES) / (perMonthBytes * (1 + backupFiles)));
}

export const isTight = (months: number | null): boolean => months !== null && months < TIGHT_MONTHS;
