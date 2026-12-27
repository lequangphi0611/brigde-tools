import { addVnDays, vnDayBounds, type VnDate } from "../../../../../shared/vn-date.ts";

/** Luật ngày của Kế hoạch ngày mai (194). Thuần: ngày VN nhận qua tham số. */

/** Chủ nhật = 0, thứ Bảy = 6. Mốc UTC của chuỗi ngày, không phụ thuộc múi giờ của tiến trình. */
const isWeekend = (day: VnDate): boolean => new Date(`${day}T00:00:00Z`).getUTCDay() % 6 === 0;

/** Ngày kế hoạch: ngày làm việc kế tiếp sau `today`, bỏ thứ Bảy và Chủ nhật, chưa tính ngày lễ. */
export function nextWorkingDay(today: VnDate): VnDate {
  let day = addVnDays(today, 1);
  while (isWeekend(day)) day = addVnDays(day, 1);
  return day;
}

/** Lệnh Hôm nay chỉ ghi vào hôm nay hoặc ngày kế hoạch. */
export const acceptsDay = (today: VnDate, day: VnDate): boolean => day === today || day === nextWorkingDay(today);

/** Mục được hiện ở ngày `day` khi việc chưa xong, hoặc xong từ 00:00 giờ VN của ngày đó trở đi. */
export const shownOnDay = (doneAt: string | null, day: VnDate): boolean => doneAt === null || Date.parse(doneAt) >= vnDayBounds(day).start.getTime();
