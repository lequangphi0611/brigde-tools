/**
 * Ngày theo giờ Việt Nam (090 D-1), nền chung của mọi tool (147). Giờ VN cố định UTC+7, không DST: mọi phép tính dùng số học trên epoch
 * và getter UTC, không `Intl`, không múi giờ của tiến trình hay trình duyệt, không `TZ`.
 */
export const VN_UTC_OFFSET_MINUTES = 420;
const OFFSET_MS = VN_UTC_OFFSET_MINUTES * 60_000;
const DAY_MS = 86_400_000;

/** Ngày đầu tiên xem được (090 Câu hỏi 8). */
export const VN_DATE_MIN = "2000-01-01";
/** Ngày lịch VN `YYYY-MM-DD` (VO). Dựng bằng `parseVnDate`, `vnDateOf` hoặc `addVnDays`. */
export type VnDate = string & { readonly __brand: "VnDate" };

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n: number, w = 2): string => String(n).padStart(w, "0");

/** Epoch (ms) của 00:00 UTC ngày lịch `y-m-d`; `null` khi không phải ngày có thật. Đúng cả năm < 100 (không dùng `Date.UTC` trực tiếp). */
function utcMidnightOf(y: number, m: number, d: number): number | null {
  const t = new Date(0);
  t.setUTCFullYear(y, m - 1, d);
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.getTime() : null;
}

/** Ngày lịch của epoch `ms` đọc bằng getter UTC. */
function calendarDateOf(ms: number): string {
  const t = new Date(ms);
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** 00:00 UTC (epoch ms) của chuỗi `YYYY-MM-DD` đã đúng dạng. */
function midnightOf(date: string): number {
  const m = DATE.exec(date);
  const ms = m ? utcMidnightOf(Number(m[1]), Number(m[2]), Number(m[3])) : null;
  if (ms === null) throw new TypeError("không phải ngày lịch YYYY-MM-DD"); // chỉ xảy ra khi bỏ qua parseVnDate
  return ms;
}

/** Ngày VN từ chuỗi người dùng: đúng `YYYY-MM-DD`, là ngày có thật, từ `2000-01-01`. Sai → `null`. Thuần. */
export function parseVnDate(raw: string): VnDate | null {
  const m = DATE.exec(raw);
  if (!m) return null;
  if (utcMidnightOf(Number(m[1]), Number(m[2]), Number(m[3])) === null) return null;
  return raw >= VN_DATE_MIN ? (raw as VnDate) : null;
}

/** Ngày lịch VN của một thời điểm: ngày lịch của `instant + 7h` (getter UTC). */
export function vnDateOf(instant: Date): VnDate {
  return calendarDateOf(instant.getTime() + OFFSET_MS) as VnDate;
}

/** Giờ bắt đầu hiển thị `HH:mm` theo giờ VN. */
export function vnTimeOf(instant: Date): string {
  const t = new Date(instant.getTime() + OFFSET_MS);
  return `${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
}

/** `date + n` ngày lịch (qua tháng, năm, 29/02). */
export function addVnDays(date: VnDate, n: number): VnDate {
  return calendarDateOf(midnightOf(date) + n * DAY_MS) as VnDate;
}

/** Số ngày từ `from` tới `to` (`to − from`). */
export function vnDaysBetween(from: VnDate, to: VnDate): number {
  return Math.round((midnightOf(to) - midnightOf(from)) / DAY_MS);
}

/** Ranh giới ngày VN: `[date 00:00+07:00, date+1 00:00+07:00)` = `[date−1 17:00Z, date 17:00Z)`. */
export function vnDayBounds(date: VnDate): { readonly start: Date; readonly end: Date } {
  const start = midnightOf(date) - OFFSET_MS;
  return { start: new Date(start), end: new Date(start + DAY_MS) };
}
