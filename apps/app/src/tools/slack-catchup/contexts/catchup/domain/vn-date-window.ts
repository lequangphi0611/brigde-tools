/**
 * Cửa sổ đọc (170): khoảng ngày nghỉ theo giờ Việt Nam (UTC+7 cố định) đổi sang mốc giây của Slack, cộng số ngày đọc lùi để bắt thread
 * bắt đầu trước kỳ nghỉ mà có trả lời mới. Thuần: không đọc đồng hồ.
 */
export const MAX_RANGE_DAYS = 60;
export const MAX_LOOKBACK_DAYS = 90;
const DAY_SECONDS = 86_400;
const VN_OFFSET_SECONDS = 7 * 3_600;

export interface VnDateWindow {
  /** 00:00 ngày `from` giờ VN (giây epoch). */
  readonly rangeStart: number;
  /** 00:00 ngày sau `to` giờ VN (giây epoch), không gồm. */
  readonly rangeEnd: number;
  /** `rangeStart` trừ số ngày đọc lùi: mốc `oldest` khi đọc history. */
  readonly readStart: number;
  readonly lookbackDays: number;
}

export type VnDateWindowResult = { readonly ok: true; readonly window: VnDateWindow } | { readonly ok: false; readonly reason: "bad_date" | "from_after_to" | "range_too_long" | "bad_lookback" };

/** Ngày `YYYY-MM-DD` có thật → số ngày kể từ epoch; sai thì `null`. */
export function vnDayNumber(text: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const back = new Date(ms);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return ms / 86_400_000;
}

export function vnDateWindow(from: string, to: string, lookbackDays: number): VnDateWindowResult {
  const f = vnDayNumber(from);
  const t = vnDayNumber(to);
  if (f === null || t === null) return { ok: false, reason: "bad_date" };
  if (f > t) return { ok: false, reason: "from_after_to" };
  if (t - f + 1 > MAX_RANGE_DAYS) return { ok: false, reason: "range_too_long" };
  if (!Number.isInteger(lookbackDays) || lookbackDays < 0 || lookbackDays > MAX_LOOKBACK_DAYS) return { ok: false, reason: "bad_lookback" };
  const rangeStart = f * DAY_SECONDS - VN_OFFSET_SECONDS;
  const rangeEnd = (t + 1) * DAY_SECONDS - VN_OFFSET_SECONDS;
  return { ok: true, window: { rangeStart, rangeEnd, readStart: rangeStart - lookbackDays * DAY_SECONDS, lookbackDays } };
}
