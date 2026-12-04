/** `YYYY-MM-DD HH:mm` theo giờ máy; `offsetMinutes` = phút lệch về phía đông UTC (UTC+7 = 420). Thuần: giờ máy do adapter cung cấp. */
export function formatLocalTime(iso: string, offsetMinutes: number): string {
  const d = new Date(Date.parse(iso) + offsetMinutes * 60_000);
  const p = (n: number, len = 2) => String(n).padStart(len, "0");
  return `${p(d.getUTCFullYear(), 4)}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
