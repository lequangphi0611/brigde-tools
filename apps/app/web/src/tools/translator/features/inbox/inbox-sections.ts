import { formatClockTime, formatDateTime, formatTime } from "../../../../shared/lib/format-time.ts";
import type { IssueRowDto } from "./api.ts";

/**
 * Mục Inbox (108, D-1): Inbox chia dòng thành các mục theo thứ tự hiển thị. Nhóm khớp số (`number_match`) đứng đầu khi tìm
 * "số hoặc chữ" (010 Q-1); còn lại là Nhóm ngày Inbox (`day`) theo ngày của `Issue.updatedAt` theo giờ máy người xem
 * (múi giờ trình duyệt, không theo đồng hồ server; khác "Hôm nay" của worklog 090). Khối "Đã ghim" (`pinned`, 111) đứng đầu tiên
 * khi không tìm (server trả riêng, khối và nhóm khớp số không cùng lúc).
 */
export interface InboxSectionRow {
  readonly ghUpdatedAt: string;
  readonly matchedByNumber: boolean;
}

export type InboxSectionKind = "pinned" | "number_match" | "day";

export type InboxSection<R extends InboxSectionRow = IssueRowDto> =
  | { readonly kind: "pinned"; readonly rows: readonly R[] }
  | { readonly kind: "number_match"; readonly rows: readonly R[] }
  | {
      readonly kind: "day";
      /** `YYYY-MM-DD` theo giờ máy, hoặc `"invalid"`. */
      readonly dayKey: string;
      readonly label: string;
      readonly rows: readonly R[];
      /** Nhóm ngày cuối còn dòng cùng ngày bị trần 100 cắt (D-4). */
      readonly partial: boolean;
    };

export const INVALID_DAY_KEY = "invalid";
export const NUMBER_MATCH_LABEL = "Khớp số issue";
/** Tiêu đề khối "Đã ghim" (111 D-7): không chứa chữ "Inbox" (e2e đếm heading "Inbox"). */
export const PINNED_LABEL = "Đã ghim";
export const PARTIAL_DAY_NOTE = "Ngày này còn issue chưa hiện vì danh sách dừng ở 100 dòng. Dùng ô tìm để thu hẹp.";

const p2 = (n: number): string => String(n).padStart(2, "0");
const keyOfDate = (d: Date): string => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

/** Ngày lịch `YYYY-MM-DD` của thời điểm `iso` theo múi giờ trình duyệt; ISO không hợp lệ → `"invalid"`. */
export function localDayKey(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? INVALID_DAY_KEY : keyOfDate(d);
}

/**
 * Nhãn nhóm ngày (so ngày lịch, không so 24 giờ): ngày của `now` → "Hôm nay"; ngày lịch trước đó → "Hôm qua";
 * cùng năm (kể cả ngày sau hôm nay) → "dd/mm"; khác năm → "dd/mm/yyyy"; `"invalid"` → "Không rõ ngày".
 */
export function dayGroupLabel(dayKey: string, now: Date): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (m === null) return "Không rõ ngày";
  if (dayKey === keyOfDate(now)) return "Hôm nay";
  // Lùi một ngày lịch bằng hàm dựng Date: đúng qua tháng/năm và ngày đổi giờ mùa hè.
  if (dayKey === keyOfDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return "Hôm qua";
  const [, y, mo, d] = m;
  return Number(y) === now.getFullYear() ? `${d}/${mo}` : `${d}/${mo}/${y}`;
}

/**
 * Chia dòng (đã sắp bởi server) thành mục: `options.pinned` không rỗng → mục `pinned` đầu tiên (111, giữ thứ tự server); dòng
 * `matchedByNumber` → một mục `number_match`; dòng còn lại, giữ nguyên
 * thứ tự, cắt thành các đoạn liền nhau cùng ngày → mỗi đoạn một mục `day` (không sắp lại, không gộp hai đoạn trùng ngày).
 * `partial` chỉ ở mục `day` cuối cùng, khi dòng đầu tiên bị cắt (`nextOmittedUpdatedAt`) cùng ngày với mục đó.
 */
export function groupInboxRows<R extends InboxSectionRow>(
  rows: readonly R[],
  now: Date,
  options: { readonly nextOmittedUpdatedAt: string | null; readonly pinned?: readonly R[] },
): InboxSection<R>[] {
  const sections: InboxSection<R>[] = [];
  if (options.pinned !== undefined && options.pinned.length > 0) sections.push({ kind: "pinned", rows: options.pinned });
  const byNumber = rows.filter((r) => r.matchedByNumber);
  if (byNumber.length > 0) sections.push({ kind: "number_match", rows: byNumber });

  const days: { dayKey: string; rows: R[] }[] = [];
  for (const row of rows) {
    if (row.matchedByNumber) continue;
    const dayKey = localDayKey(row.ghUpdatedAt);
    const last = days[days.length - 1];
    if (last !== undefined && last.dayKey === dayKey) last.rows.push(row);
    else days.push({ dayKey, rows: [row] });
  }
  const omittedDay = options.nextOmittedUpdatedAt === null ? null : localDayKey(options.nextOmittedUpdatedAt);
  days.forEach((d, i) => {
    const partial = i === days.length - 1 && omittedDay !== null && omittedDay === d.dayKey;
    sections.push({ kind: "day", dayKey: d.dayKey, label: dayGroupLabel(d.dayKey, now), rows: d.rows, partial });
  });
  return sections;
}

/** Dòng của mọi mục theo thứ tự hiển thị (thứ tự j/k của panel, 027). */
export function flattenSections<R extends InboxSectionRow>(sections: readonly InboxSection<R>[]): R[] {
  return sections.flatMap((s) => s.rows);
}

/** Nhãn tiêu đề của một mục. */
export function inboxSectionLabel(section: InboxSection<InboxSectionRow>): string {
  return section.kind === "pinned" ? PINNED_LABEL : section.kind === "number_match" ? NUMBER_MATCH_LABEL : section.label;
}

/**
 * `id` của tiêu đề mỗi mục (`aria-labelledby` của danh sách): `inbox-group-<dayKey>` / `inbox-group-number-match` / `inbox-group-pinned` (111);
 * trùng thì thêm `-2`, `-3`.
 */
export function inboxSectionHeadingIds(sections: readonly InboxSection<InboxSectionRow>[]): string[] {
  const seen = new Map<string, number>();
  return sections.map((s) => {
    const base = s.kind === "pinned" ? "inbox-group-pinned" : s.kind === "number_match" ? "inbox-group-number-match" : `inbox-group-${s.dayKey}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  });
}

/**
 * Giờ trên dòng (D-6): trong nhóm ngày chỉ `HH:mm` (ngày ở tiêu đề) kèm `title` ngày giờ đầy đủ; trong nhóm khớp số và khối "Đã ghim"
 * (111, khối không có tiêu đề ngày) như `formatTime`.
 */
export function inboxRowTime(kind: InboxSectionKind, iso: string, now: Date): { readonly text: string; readonly title: string | null } {
  if (kind === "number_match" || kind === "pinned" || localDayKey(iso) === INVALID_DAY_KEY) return { text: formatTime(iso, now), title: null };
  return { text: formatClockTime(iso), title: formatDateTime(iso) };
}
