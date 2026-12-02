const p2 = (n: number): string => String(n).padStart(2, "0");

/**
 * Giờ theo múi giờ của trình duyệt, 24 giờ: hôm nay `HH:mm`; khác ngày cùng năm `dd/MM HH:mm`; khác năm `dd/MM/yyyy HH:mm`.
 * `iso` không hợp lệ thì trả nguyên chuỗi.
 */
export function formatTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const hm = `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  if (d.getFullYear() !== now.getFullYear()) return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${hm}`;
  if (d.getMonth() !== now.getMonth() || d.getDate() !== now.getDate()) return `${p2(d.getDate())}/${p2(d.getMonth() + 1)} ${hm}`;
  return hm;
}
