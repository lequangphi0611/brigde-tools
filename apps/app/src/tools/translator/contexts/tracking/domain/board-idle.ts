import { vnDaysBetween, type VnDate } from "../../../../../shared/vn-date.ts";

/** Từ ngần này ngày không ai mở thì nêu board (epic app-operations mục 4). */
export const BOARD_IDLE_DAYS = 30;
/** Số ngày giữ dấu "có người mở", như số đếm lượt dùng (ADR-0086 mục 6). */
export const BOARD_OPEN_RETENTION_DAYS = 365;

export interface BoardOpenFacts {
  readonly lastOpenedOn: VnDate | null;
  /** Ngày quét xong lần đầu; `null`: chưa quét xong. Thêm lại board đã gỡ thì là ngày quét lại. */
  readonly baselinedOn: VnDate | null;
  /** (018) Ngày bấm quét lại gần nhất; `null`: chưa từng tạm dừng. */
  readonly resumedOn: VnDate | null;
  /** App biết việc mở board từ ngày này; `null`: chưa biết gì. */
  readonly countedSince: VnDate | null;
}

export interface BoardIdleness {
  readonly idleDays: number;
  /** `null`: từ lúc bắt đầu đếm cho board này tới giờ chưa ai mở. */
  readonly lastOpenedOn: VnDate | null;
}

/**
 * Board đã bao nhiêu ngày không ai mở (228), đếm từ ngày muộn nhất trong bốn ngày: không có dấu không có nghĩa là không ai mở, nếu lúc đó app chưa đếm hoặc
 * board chưa có, hoặc board đang tạm dừng quét. `null` khi chưa nói được gì.
 */
export function boardIdleness({ lastOpenedOn, baselinedOn, resumedOn, countedSince }: BoardOpenFacts, today: VnDate): BoardIdleness | null {
  if (baselinedOn === null || countedSince === null) return null;
  const knownSince = [baselinedOn, resumedOn ?? baselinedOn, countedSince].reduce((a, b) => (b > a ? b : a));
  const opened = lastOpenedOn !== null && lastOpenedOn >= knownSince ? lastOpenedOn : null;
  return { idleDays: Math.max(0, vnDaysBetween(opened ?? knownSince, today)), lastOpenedOn: opened };
}
