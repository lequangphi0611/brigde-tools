/** Giờ của trang Lỗi (225): theo giờ VN (UTC+7, không đổi giờ mùa), không theo múi giờ của máy. Ngày là chuỗi `YYYY-MM-DD` của server. */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;

const vnIso = (iso: string): string => new Date(Date.parse(iso) + VN_OFFSET_MS).toISOString();
export const vnDay = (iso: string): string => vnIso(iso).slice(0, 10);
export const timeOf = (iso: string): string => vnIso(iso).slice(11, 16);
export const dayMonth = (day: string): string => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
export const fullDay = (day: string): string => `${dayMonth(day)}/${day.slice(0, 4)}`;
/** `T3 29/12`; Chủ Nhật là `CN`. */
export const weekdayDay = (day: string): string => {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return `${weekday === 0 ? "CN" : `T${weekday + 1}`} ${dayMonth(day)}`;
};

/** Hôm nay `HH:mm`; hôm qua `HH:mm hôm qua`; xa hơn `HH:mm ngày dd/MM`. */
export function clockText(iso: string, today: string): string {
  const day = vnDay(iso);
  if (day === today) return timeOf(iso);
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);
  return day === yesterday ? `${timeOf(iso)} hôm qua` : `${timeOf(iso)} ngày ${dayMonth(day)}`;
}
