import { parseVnDate, type VnDate } from "./vn-date.ts";
import { calendarMaxDateOf, isWorkday } from "./worklog-calendar.ts";

/** Quyết định đánh dấu / bỏ ngày nghỉ (`DayOff`, 091 D-4). */
export type DayOffDecision =
  | { readonly ok: true; readonly date: VnDate }
  | { readonly ok: false; readonly error: "invalid_date" }
  | { readonly ok: false; readonly error: "not_a_workday" };

/**
 * Ngày nghỉ theo người (091 D-4): ngày VN có thật, trong `[2000-01-01, hôm nay + 366]` (sai → `invalid_date`), và là Thứ Hai … Thứ Sáu
 * (T7/CN → `not_a_workday`). Được cả ngày quá khứ (log bù) và tương lai (nghỉ phép biết trước). Thuần.
 */
export function dayOffDecisionOf(raw: string, today: VnDate): DayOffDecision {
  const date = parseVnDate(raw);
  if (date === null || date > calendarMaxDateOf(today)) return { ok: false, error: "invalid_date" };
  if (!isWorkday(date)) return { ok: false, error: "not_a_workday" };
  return { ok: true, date };
}
