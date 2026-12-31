import { VN_DATE_MIN, type VnDate } from "../domain/vn-date.ts";
import { calendarMaxDateOf } from "../domain/worklog-calendar.ts";
import type { DayOffRepository } from "./day-off-repository.port.ts";

/** Mọi ngày nghỉ đã đánh dấu. Không cắt cửa sổ: "ngày làm việc kế tiếp" có thể nằm sau một chuỗi ngày nghỉ dài. */
export function allDaysOff(dayOffs: Pick<DayOffRepository, "listBetween">, userId: number, today: VnDate): ReadonlySet<VnDate> {
  return new Set(dayOffs.listBetween(userId, VN_DATE_MIN as VnDate, calendarMaxDateOf(today)));
}
