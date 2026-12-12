/**
 * Ô Giờ của bảng nháp (095 D-12, UI-5 làm rõ 1): chữ người dùng gõ → phút. Nhận số giờ thập phân ("1.5", "1,5", "2"), dạng giờ-phút
 * ("1h", "1h30", "1h30m", "1h 30m" như ô điền sẵn), dạng phút ("45m", "45p"). Làm tròn tới phút; 1 phút tới 24h. Ô trống → `null`.
 */
export type DurationInput = { readonly ok: true; readonly minutes: number | null } | { readonly ok: false };

export const MIN_DURATION_MINUTES = 1;
export const MAX_DURATION_MINUTES = 1440;

const HOURS_RE = /^(\d+(?:[.,]\d+)?)$/;
const HOURS_MINUTES_RE = /^(\d+(?:[.,]\d+)?)\s*h(?:\s*(\d{1,2})\s*[mp]?)?$/;
const MINUTES_RE = /^(\d+)\s*[mp]$/;

const BAD: DurationInput = { ok: false };
const num = (s: string): number => Number(s.replace(",", "."));

function inRange(minutes: number): DurationInput {
  const m = Math.round(minutes);
  return Number.isFinite(m) && m >= MIN_DURATION_MINUTES && m <= MAX_DURATION_MINUTES ? { ok: true, minutes: m } : BAD;
}

export function parseDurationInput(raw: string): DurationInput {
  const s = raw.trim().toLowerCase();
  if (s === "") return { ok: true, minutes: null };
  let m = HOURS_RE.exec(s);
  if (m !== null) return inRange(num(m[1]!) * 60);
  m = HOURS_MINUTES_RE.exec(s);
  if (m !== null) {
    const extra = m[2] === undefined ? 0 : Number(m[2]);
    if (extra >= 60) return BAD;
    return inRange(num(m[1]!) * 60 + extra);
  }
  m = MINUTES_RE.exec(s);
  if (m !== null) return inRange(Number(m[1]));
  return BAD;
}
