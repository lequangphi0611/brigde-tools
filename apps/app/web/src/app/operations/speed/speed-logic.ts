/** Điều rút ra từ số liệu mà nhiều phần của trang Tốc độ cùng cần (226, mục UI). Luật vượt ngưỡng là của server, không xét lại ở đây. */
import type { MachinePeriodDto, ServiceDto, SpeedOverviewDto } from "./api.ts";
import { gbText, GIGABYTE, numberText } from "./format.ts";
import { speedCopy as copy } from "./speed-copy.ts";

/** App đứng từ chừng này nhịp trong ngày mới đáng lên câu chính. */
const MIN_STALLS = 3;
const SLOWER_MIN_CALLS = 3;
const SLOWER_MIN_MS = 1_000;
const SLOWER_TIMES = 2;
const SLOWER_MIN_DAYS = 3;
/** Mốc "máy nặng" cố định (GATE 2); ổ đĩa cùng mốc với 227. */
const HEAVY_CPU_PERCENT = 80;
const HEAVY_RAM_SHARE = 0.9;
const HEAVY_DISK_BYTES = 5 * GIGABYTE;

export const todayOf = <T>(days: readonly T[]): T => days.at(-1)!;

export const stalledToday = ({ app }: SpeedOverviewDto): boolean => todayOf(app.days).stalls >= MIN_STALLS;
export const slowRoutes = ({ app }: SpeedOverviewDto) => app.routes.filter((r) => r.over);

/** Cả 7 ngày app không có request, không có hệ ngoài, hàng đợi không có gì. */
export function noData({ app, services, queue }: SpeedOverviewDto): boolean {
  const idleQueue = !queue.paused && queue.waiting === 0 && queue.later === 0 && queue.failed === 0 && queue.days.every((d) => d.longestWaitMs === null);
  return app.days.every((d) => d.requests === 0) && services.length === 0 && idleQueue;
}

/** Trung bình lúc này và mức thường ngày của một hệ ngoài đang chậm hơn thường ngày; `null` khi không. */
export function slowerThanUsual({ now, days }: ServiceDto): { readonly now: number; readonly usual: number } | null {
  if (now.calls < SLOWER_MIN_CALLS || now.averageMs === null || now.averageMs < SLOWER_MIN_MS) return null;
  const past = days.slice(0, -1).flatMap((d) => (d.averageMs === null ? [] : [d.averageMs])).sort((a, b) => a - b);
  if (past.length < SLOWER_MIN_DAYS) return null;
  const mid = Math.floor(past.length / 2);
  const usual = past.length % 2 === 1 ? past[mid]! : (past[mid - 1]! + past[mid]!) / 2;
  return now.averageMs >= SLOWER_TIMES * usual ? { now: now.averageMs, usual } : null;
}

/** Chưa đọc được CPU thì không kết luận được máy còn nhẹ hay còn chỗ (RAM, ổ đĩa đầy thì vẫn nói được là nặng). */
export const cpuRead = (recent: MachinePeriodDto): boolean => recent.cpuPercent !== null;

/** Lý do máy đang nặng, theo thứ tự xét; rỗng là còn chỗ. */
export function heavyReasons({ cpuUsualPercent, ramBytes, ramTotalBytes, diskFreeBytes }: MachinePeriodDto): string[] {
  const reasons: string[] = [];
  if (cpuUsualPercent !== null && cpuUsualPercent >= HEAVY_CPU_PERCENT) reasons.push(copy.heavy.cpu(`${numberText(cpuUsualPercent)}%`));
  if (ramBytes !== null && ramTotalBytes !== null && ramBytes >= HEAVY_RAM_SHARE * ramTotalBytes) reasons.push(copy.heavy.ram(gbText(ramBytes), gbText(ramTotalBytes)));
  if (diskFreeBytes !== null && diskFreeBytes < HEAVY_DISK_BYTES) reasons.push(copy.heavy.disk(gbText(diskFreeBytes)));
  return reasons;
}
