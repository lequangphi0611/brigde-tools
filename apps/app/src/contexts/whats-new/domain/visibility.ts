import type { WhatsNewBatch, WhatsNewEntry } from "./whats-new.ts";

/**
 * Ai thấy đợt nào (125, D-3, D-4; ADR-0059 mục 8, 9): Mốc Có gì mới, Người đọc Có gì mới, lọc mục, thứ tự "mới nhất trên",
 * Đợt chưa xem. Thuần: không I/O, không đồng hồ (thời điểm nhận qua tham số).
 */

/** Giờ Việt Nam cố định UTC+7, không DST (cùng quy ước với ngày VN của Worklog, viết lại ở đây vì context không import tool: L18). */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

const pad = (n: number, w = 2): string => String(n).padStart(w, "0");

/**
 * Ngày lịch giờ VN (`YYYY-MM-DD`) của một thời điểm ISO; chuỗi không đọc được → `null`. Dùng chung cho Mốc Có gì mới (125) và
 * `date` của Đợt phát hành lúc gom (124, D-1: cùng quy ước với mốc).
 */
export function whatsNewDateOf(iso: string): string | null {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const t = new Date(ms + VN_OFFSET_MS);
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/**
 * Mốc Có gì mới của tài khoản: ngày lịch giờ VN (`YYYY-MM-DD`) của `created_at` (ISO UTC). Đợt có `date` trước mốc không hiện với
 * tài khoản đó; đợt cùng ngày với mốc vẫn hiện. Chuỗi không đọc được → `null` (không có đợt nào).
 */
export function whatsNewStartDate(createdAt: string): string | null {
  return whatsNewDateOf(createdAt);
}

/**
 * Người đọc Có gì mới: `tools` = các giá trị `tool` mục được phép thấy (admin: mọi tool Có gì mới; member: `app` + tool được cấp).
 * Server dựng từ người dùng + quyền đã gắn trên request; context nhận dữ liệu thuần.
 */
export interface WhatsNewReader {
  readonly userId: number;
  readonly isAdmin: boolean;
  readonly tools: readonly string[];
}

/** Mục thấy được ⇔ `tool ∈ reader.tools` và (`audience = everyone` hoặc người đọc là admin). */
export const isEntryVisibleTo = (entry: WhatsNewEntry, reader: WhatsNewReader): boolean =>
  reader.tools.includes(entry.tool) && (entry.audience === "everyone" || reader.isAdmin);

/** Mục thấy được của người đọc, giữ thứ tự trong file. */
export function visibleEntries(entries: readonly WhatsNewEntry[], reader: WhatsNewReader): WhatsNewEntry[] {
  return entries.filter((entry) => isEntryVisibleTo(entry, reader));
}

/** "Mới nhất trên": `date` giảm dần, cùng `date` thì `id` giảm dần (so chuỗi; tất định). */
export function compareNewestFirst(a: { readonly id: string; readonly date: string }, b: { readonly id: string; readonly date: string }): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return a.id === b.id ? 0 : a.id < b.id ? 1 : -1;
}

/** Bản sắp "mới nhất trên" (không đổi mảng gốc). */
export function sortNewestFirst<T extends { readonly id: string; readonly date: string }>(batches: readonly T[]): T[] {
  return [...batches].sort(compareNewestFirst);
}

/** Đợt như người đọc thấy: chỉ `id`, `date` và mục thấy được (không `stories`, không `publish`). */
export interface WhatsNewVisibleBatch {
  readonly id: string;
  readonly date: string;
  readonly entries: readonly WhatsNewEntry[];
}

/**
 * Đợt đang hiện với người đọc, chưa xét dấu đã xem (D-7: chỉ những đợt này được đánh dấu): `publish: true`, `date ≥ mốc`, còn ≥ 1 mục
 * thấy được. Mốc `null` → rỗng. Kết quả sắp "mới nhất trên", mục đã lọc.
 */
export function visibleBatchesFor(batches: readonly WhatsNewBatch[], reader: WhatsNewReader, startDate: string | null): WhatsNewVisibleBatch[] {
  if (startDate === null) return [];
  const out: WhatsNewVisibleBatch[] = [];
  for (const b of batches) {
    if (!b.publish || b.date < startDate) continue;
    const entries = visibleEntries(b.entries, reader);
    if (entries.length > 0) out.push({ id: b.id, date: b.date, entries });
  }
  return sortNewestFirst(out);
}

/** Đợt chưa xem: đợt đang hiện với người đọc (`visibleBatchesFor`) mà người đó chưa đánh dấu. */
export function unseenBatchesFor(
  batches: readonly WhatsNewBatch[],
  reader: WhatsNewReader,
  startDate: string | null,
  seen: ReadonlySet<string>,
): WhatsNewVisibleBatch[] {
  return visibleBatchesFor(batches, reader, startDate).filter((b) => !seen.has(b.id));
}
