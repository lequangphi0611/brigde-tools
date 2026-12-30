import type { MachineReading } from "../../../shared/ports/machine-probe.port.ts";
import type { VnDate } from "../../../shared/vn-date.ts";

/** Máy chạy app trong một ngày VN (222): số cao nhất của CPU, RAM; số mới nhất của ổ đĩa, DB. Dung lượng tính bằng byte. */
export interface MachineDay {
  readonly day: VnDate;
  /** CPU cả máy cao nhất, trung bình trong một nhịp đo; `null` khi chưa đọc được. `cpuPeakAt` (ISO UTC) là lúc đạt số đó. */
  readonly cpuPeakPercent: number | null;
  readonly cpuPeakAt: string | null;
  /** RAM cả máy cao nhất, và RAM của app lúc app dùng nhiều nhất: hai lúc có thể khác nhau. */
  readonly ramPeakBytes: number;
  readonly ramTotalBytes: number;
  readonly appRamPeakBytes: number;
  readonly diskFreeBytes: number | null;
  readonly diskTotalBytes: number | null;
  readonly dbBytes: number | null;
  /** Lần đọc mới nhất. */
  readonly readAt: string;
}

export const machineDayOf = (day: VnDate, at: string, r: MachineReading): MachineDay => ({
  day,
  cpuPeakPercent: r.cpuPercent,
  cpuPeakAt: r.cpuPercent === null ? null : at,
  ramPeakBytes: r.ramUsedBytes,
  ramTotalBytes: r.ramTotalBytes,
  appRamPeakBytes: r.appRamBytes,
  diskFreeBytes: r.diskFreeBytes,
  diskTotalBytes: r.diskTotalBytes,
  dbBytes: r.dbBytes,
  readAt: at,
});

/** Gộp hai phần của cùng một ngày; `later` là phần đọc sau. Lần đọc sau không đọc được ổ đĩa hay DB thì giữ số cũ. */
export function mergeMachineDay(earlier: MachineDay, later: MachineDay): MachineDay {
  const higher = later.cpuPeakPercent !== null && (earlier.cpuPeakPercent === null || later.cpuPeakPercent > earlier.cpuPeakPercent) ? later : earlier;
  return {
    day: earlier.day,
    cpuPeakPercent: higher.cpuPeakPercent,
    cpuPeakAt: higher.cpuPeakAt,
    ramPeakBytes: Math.max(earlier.ramPeakBytes, later.ramPeakBytes),
    ramTotalBytes: later.ramTotalBytes,
    appRamPeakBytes: Math.max(earlier.appRamPeakBytes, later.appRamPeakBytes),
    diskFreeBytes: later.diskFreeBytes ?? earlier.diskFreeBytes,
    diskTotalBytes: later.diskTotalBytes ?? earlier.diskTotalBytes,
    dbBytes: later.dbBytes ?? earlier.dbBytes,
    readAt: later.readAt,
  };
}
