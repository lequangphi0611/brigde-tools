import type { JqlDate, JqlWindow } from "../../../shared/ports/jira-gateway.port.ts";
import { addVnDays, vnDaysBetween, type VnDate } from "../../../../../shared/vn-date.ts";

/** Ngày VN ở `shared/vn-date.ts` (147); xuất lại để code Worklog import như cũ. File này giữ phần riêng của Worklog. */
export { addVnDays, parseVnDate, VN_DATE_MIN, VN_UTC_OFFSET_MINUTES, vnDateOf, vnDayBounds, vnDaysBetween, vnTimeOf, type VnDate } from "../../../../../shared/vn-date.ts";

/** Khoảng ngày tối đa của một lần đọc (090 D-2, Câu hỏi 10). */
export const MAX_VN_RANGE_DAYS = 31;

/** Khoảng ngày VN liên tiếp `[from, to]` (cả hai đầu), 1–31 ngày. */
export interface VnDateRange {
  readonly from: VnDate;
  readonly to: VnDate;
}

/**
 * Khoảng ngày đọc được (090 D-5): `from ≤ to ≤ today`, tối đa 31 ngày. Sai → `null` (application trả `invalid_date`, không gọi Jira).
 */
export function vnDateRangeOf(from: VnDate, to: VnDate, today: VnDate): VnDateRange | null {
  if (to < from || to > today) return null;
  return vnDaysBetween(from, to) + 1 <= MAX_VN_RANGE_DAYS ? { from, to } : null;
}

/** Mọi ngày của khoảng, theo thứ tự. */
export function vnDatesOf(range: VnDateRange): VnDate[] {
  const out: VnDate[] = [];
  for (let d = range.from; d <= range.to; d = addVnDays(d, 1)) out.push(d);
  return out;
}

/**
 * Cửa sổ JQL (090 D-2, GZ4 chưa đo): nới thêm một ngày mỗi phía, nên mọi lệch múi giờ hồ sơ Jira ≤ 24h đều được phủ. Ngày lịch thuần.
 */
export function jqlWindowOf(from: VnDate, to: VnDate): JqlWindow {
  return { from: addVnDays(from, -1) as string as JqlDate, to: addVnDays(to, 1) as string as JqlDate };
}
