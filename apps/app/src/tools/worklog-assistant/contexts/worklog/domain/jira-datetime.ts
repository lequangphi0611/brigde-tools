/** Dạng thời điểm Jira trả (`2026-12-11T09:00:00.000+0700`): ngày-giờ + phần nghìn giây tuỳ chọn (1–3 chữ số) + `Z` | `±HHMM` | `±HH:MM`. */
const JIRA_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(?:(Z)|([+-])(\d{2})(:?)(\d{2}))$/;
/** Offset lớn nhất có thật (UTC+14). */
const MAX_OFFSET_MINUTES = 14 * 60;

/**
 * Thời điểm tuyệt đối từ chuỗi `started` của Jira (090 D-3) → ISO UTC (`…Z`, có phần nghìn giây). Mọi trường phải trong khoảng hợp lệ
 * (ngày có thật, giờ 0–23, phút/giây 0–59, offset ≤ 14 giờ); thiếu offset, chuỗi thừa hay sai dạng → `null` (adapter coi là `not_jira`).
 * Không dùng `Date.parse` với chuỗi của Jira. Thuần.
 */
export function parseJiraDateTime(raw: string): string | null {
  const m = JIRA_DATE_TIME.exec(raw);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = [m[1], m[2], m[3], m[4], m[5], m[6]].map(Number) as [number, number, number, number, number, number];
  if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59 || s > 59) return null;
  const ms = m[7] === undefined ? 0 : Number(m[7].padEnd(3, "0"));
  let offset = 0;
  if (m[8] === undefined) {
    const oh = Number(m[10]);
    const om = Number(m[12]);
    if (om > 59) return null;
    offset = (oh * 60 + om) * (m[9] === "-" ? -1 : 1);
    if (Math.abs(offset) > MAX_OFFSET_MINUTES) return null;
  }
  const t = new Date(0);
  t.setUTCFullYear(y, mo - 1, d);
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  t.setUTCHours(h, mi, s, ms);
  return new Date(t.getTime() - offset * 60_000).toISOString();
}
