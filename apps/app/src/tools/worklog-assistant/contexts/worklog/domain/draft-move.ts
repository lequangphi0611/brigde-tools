import type { VnDate } from "./vn-date.ts";
import { compareEntries, DRAFT_LIMITS, type DraftEntry } from "./worklog-draft.ts";

export interface DraftMove {
  readonly fromDate: VnDate;
  /** Bằng `fromDate` = chỉ xoá dấu ngày đoán, không chuyển. */
  readonly toDate: VnDate;
  readonly entryIds: readonly number[];
}

export type DraftMoveResult =
  | { readonly ok: true; readonly days: ReadonlyArray<{ readonly date: VnDate; readonly entries: readonly DraftEntry[] }> }
  | { readonly ok: false; readonly error: "draft_changed" }
  | { readonly ok: false; readonly error: "too_many_entries"; readonly date: VnDate; readonly max: number };

/**
 * Chuyển ngày các dòng nháp do người dùng chọn (202 D-5): **tất cả hoặc không**. Dòng nào không còn ở `fromDate` →
 * `draft_changed`. Dòng chuyển đi xếp cuối ngày đích theo thứ tự cũ; ngày thành rõ (`dateGuessed: false`), các trường khác giữ nguyên.
 * `days` = nháp mới của các ngày thật sự đổi, tăng dần (rỗng khi ngày đích là ngày nguồn và dòng đã rõ sẵn). `current` = nháp hiện tại của hai ngày. Thuần.
 */
export function moveDraftEntries(current: readonly DraftEntry[], move: DraftMove): DraftMoveResult {
  const ids = new Set(move.entryIds);
  const from = current.filter((e) => e.date === move.fromDate).sort(compareEntries);
  const picked = from.filter((e) => ids.has(e.id));
  if (picked.length !== ids.size) return { ok: false, error: "draft_changed" };
  if (move.toDate === move.fromDate) {
    if (picked.every((e) => !e.dateGuessed)) return { ok: true, days: [] };
    return { ok: true, days: [{ date: move.fromDate, entries: from.map((e) => (ids.has(e.id) ? { ...e, dateGuessed: false } : e)) }] };
  }
  const target = current.filter((e) => e.date === move.toDate).sort(compareEntries);
  if (target.length + picked.length > DRAFT_LIMITS.entriesPerDay) return { ok: false, error: "too_many_entries", date: move.toDate, max: DRAFT_LIMITS.entriesPerDay };
  const next = target.reduce((max, e) => Math.max(max, e.position), -1) + 1;
  const moved = picked.map((e, i) => ({ ...e, date: move.toDate, position: next + i, dateGuessed: false }));
  const days = [
    { date: move.fromDate, entries: from.filter((e) => !ids.has(e.id)) },
    { date: move.toDate, entries: [...target, ...moved] },
  ];
  return { ok: true, days: days.sort((a, b) => (a.date < b.date ? -1 : 1)) };
}
