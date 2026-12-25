/** Cách viết ngày, giờ và tên channel dùng chung giữa chọn channel (175f) và memo (176f, 177f). Thuần. */

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function formatDate(date: string): string {
  const m = DATE.exec(date);
  return m === null ? date : `${m[3]}/${m[2]}/${m[1]}`;
}

/** Số ngày gồm cả hai đầu; `null` khi thiếu ngày, sai dạng hay từ ngày sau đến ngày. */
export function dayCount(from: string, to: string): number | null {
  if (!DATE.test(from) || !DATE.test(to)) return null;
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  return Number.isInteger(days) && days > 0 ? days : null;
}

/** Kỳ của memo: `dd/MM/yyyy – dd/MM/yyyy (n ngày)`. */
export function periodLine(from: string, to: string): string {
  const days = dayCount(from, to);
  const span = `${formatDate(from)} – ${formatDate(to)}`;
  return days === null ? span : `${span} (${days} ngày)`;
}

/** Giờ Việt Nam cố định (UTC+7, không đổi giờ mùa), bất kể múi giờ của trình duyệt. Sai dạng → `null`. */
export function vnDateTime(iso: string): { readonly time: string; readonly date: string } | null {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return null;
  const vn = new Date(at + 7 * 3_600_000).toISOString();
  return { time: vn.slice(11, 16), date: formatDate(vn.slice(0, 10)) };
}

export const channelTitle = (channel: { readonly name: string; readonly channelId: string }): string =>
  channel.name === "" ? `Channel không có tên ${channel.channelId}` : `#${channel.name}`;

export const formatCount = (n: number): string => n.toLocaleString("vi-VN");
