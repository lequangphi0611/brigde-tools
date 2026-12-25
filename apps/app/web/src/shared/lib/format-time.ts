const p2 = (n: number): string => String(n).padStart(2, "0");
const hm = (d: Date): string => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
const parse = (iso: string): Date | null => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * Giờ theo múi giờ của trình duyệt, 24 giờ: hôm nay `HH:mm`; khác ngày cùng năm `dd/MM HH:mm`; khác năm `dd/MM/yyyy HH:mm`.
 * `iso` không hợp lệ thì trả nguyên chuỗi.
 */
export function formatTime(iso: string, now: Date = new Date()): string {
  const d = parse(iso);
  if (d === null) return iso;
  if (d.getFullYear() !== now.getFullYear()) return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${hm(d)}`;
  if (d.getMonth() !== now.getMonth() || d.getDate() !== now.getDate()) return `${p2(d.getDate())}/${p2(d.getMonth() + 1)} ${hm(d)}`;
  return hm(d);
}

/** Chỉ giờ `HH:mm` (24 giờ, múi giờ trình duyệt), không ngày. `iso` không hợp lệ thì trả nguyên chuỗi. */
export function formatClockTime(iso: string): string {
  const d = parse(iso);
  return d === null ? iso : hm(d);
}

/** Ngày giờ đầy đủ `dd/MM/yyyy HH:mm` (múi giờ trình duyệt). `iso` không hợp lệ thì trả nguyên chuỗi. */
export function formatDateTime(iso: string): string {
  const d = parse(iso);
  return d === null ? iso : `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${hm(d)}`;
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** `dd/MM/yyyy HH:mm` theo giờ Việt Nam (UTC+7, không đổi giờ mùa), bất kể múi giờ trình duyệt. `iso` không hợp lệ thì trả nguyên chuỗi. */
export function formatVnDateTime(iso: string): string {
  const d = parse(iso);
  if (d === null) return iso;
  const vn = new Date(d.getTime() + VN_OFFSET_MS);
  return `${p2(vn.getUTCDate())}/${p2(vn.getUTCMonth() + 1)}/${vn.getUTCFullYear()} ${p2(vn.getUTCHours())}:${p2(vn.getUTCMinutes())}`;
}
