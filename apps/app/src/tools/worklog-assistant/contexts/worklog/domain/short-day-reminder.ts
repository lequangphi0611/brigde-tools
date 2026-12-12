import { addVnDays, VN_DATE_MIN, type VnDate, type VnDateRange } from "./vn-date.ts";
import { baseStatusOf, dayStatusOf, monthOf, monthPeriodOf } from "./worklog-calendar.ts";

/**
 * Cửa sổ và số ngày thiếu cho lời nhắc (092 D-1). Hàm thuần trên ngày VN của 090 (`VnDate`, UTC+7 cố định): không `Date.now`, không
 * `Intl`, không múi giờ tiến trình. "Hôm nay" và ngày liên kết luôn là tham số (application lấy từ `Clock` và liên kết Jira).
 */

/** Cửa sổ đếm ngày thiếu `[from, to]` (cả hai đầu): `from = max(ngày liên kết, ngày 1 tháng trước)`, `to = hôm qua`. */
export type ShortDayWindow = VnDateRange;

/** Ngày 1 của tháng trước tháng của `today`, không trước `2000-01-01` (ngày đầu tiên xem được của 090). */
function firstOfPreviousMonth(today: VnDate): VnDate {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const [y, m] = month === 1 ? [year - 1, 12] : [year, month - 1];
  const first = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-01`;
  return (first < VN_DATE_MIN ? VN_DATE_MIN : first) as VnDate;
}

/**
 * Cửa sổ đếm (092 D-1): `[max(linkedDate, ngày 1 tháng trước), today − 1]`; `from > to` (liên kết hôm nay hoặc sau đó) → `null`
 * (không có ngày nào để đếm, không đọc Jira). Hôm nay không bao giờ nằm trong cửa sổ (091: hôm nay không tính thiếu).
 */
export function shortDayWindowOf(linkedDate: VnDate, today: VnDate): ShortDayWindow | null {
  const floor = firstOfPreviousMonth(today);
  const from = linkedDate > floor ? linkedDate : floor;
  const to = addVnDays(today, -1);
  return from > to ? null : { from, to };
}

/**
 * Tách cửa sổ theo tháng thành các khoảng liên tiếp theo thứ tự thời gian (092 D-1), mỗi khoảng nằm trọn trong một tháng nên ≤ 31 ngày
 * (một `ReadMyWorklogs.range` mỗi khoảng). Cửa sổ của `shortDayWindowOf` chỉ phủ tháng trước và tháng này → tối đa hai khoảng.
 */
export function windowChunksOf(window: ShortDayWindow): VnDateRange[] {
  const chunks: VnDateRange[] = [];
  let from = window.from;
  while (from <= window.to) {
    const month = monthPeriodOf(monthOf(from));
    if (month === null) throw new Error("ngày của cửa sổ phải thuộc một tháng hợp lệ"); // bất biến: from là VnDate ≥ 2000-01-01
    const to = month.to < window.to ? month.to : window.to;
    chunks.push({ from, to });
    from = addVnDays(to, 1);
  }
  return chunks;
}

/**
 * Số ngày thiếu cần log (092 D-1): số ngày `d` của cửa sổ có trạng thái hiển thị `short` theo nguyên luật 091
 * (`baseStatusOf` rồi `dayStatusOf`): T7/CN và ngày nghỉ không bao giờ tính; dưới 25 200 giây là thiếu. `dayTotals` phải có tổng của
 * mọi ngày trong cửa sổ: thiếu một ngày là lỗi lập trình (không bao giờ đếm một phần) → ném.
 */
export function shortDayCountOf(window: ShortDayWindow, today: VnDate, dayTotals: ReadonlyMap<VnDate, number>, daysOff: Iterable<VnDate>): number {
  const off = new Set<string>(daysOff);
  let count = 0;
  for (let date = window.from; date <= window.to; date = addVnDays(date, 1)) {
    const total = dayTotals.get(date);
    if (total === undefined) throw new Error("bản đếm thiếu tổng của một ngày trong cửa sổ"); // không đếm một phần
    if (dayStatusOf(baseStatusOf(date, today, total), off.has(date)) === "short") count += 1;
  }
  return count;
}
