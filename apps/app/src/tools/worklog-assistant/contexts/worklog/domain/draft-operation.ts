import { parseVnDate, type VnDate } from "./vn-date.ts";
import {
  DRAFT_LIMITS,
  compareEntries,
  firstProposalOf,
  parseDraftEntry,
  ticketSourceOf,
  type AiOrigin,
  type DraftEntry,
  type DraftEntryFields,
  type DraftEntryIssueCode,
  type TicketSource,
} from "./worklog-draft.ts";

/** Số thao tác tối đa của một lượt (095 D-3, Câu hỏi 5). */
export const MAX_DRAFT_OPERATIONS = 30;

/** Dòng trong thao tác (D-4): ngày thô đã chốt (202, `resolveDraftDates`) + các trường thô. */
export interface DraftEntryInput extends DraftEntryFields {
  readonly date: string;
  readonly dateGuessed: boolean;
}

/** Thao tác nháp (095 D-3). `update` thay cả dòng (AI có bản hiện tại trong prompt), đổi được ngày. Không có "gộp". */
export type DraftOperation =
  | { readonly op: "add"; readonly entry: DraftEntryInput }
  | { readonly op: "update"; readonly entryId: number; readonly entry: DraftEntryInput }
  | { readonly op: "delete"; readonly entryId: number };

/** Ngữ cảnh của một lượt: hôm nay (VN), dữ liệu tính nguồn ticket, phần chung của `aiOrigin`. */
export interface ApplyDraftContext {
  readonly today: VnDate;
  readonly ruleTickets: ReadonlySet<string>;
  /** Chữ các tin người dùng có trong prompt lượt đó (kể cả tin mới). */
  readonly userTexts: readonly string[];
  readonly origin: Omit<AiOrigin, "aiEntry">;
}

export type DraftChange = "added" | "updated" | "deleted";

/** Một dòng bị chạm (bảng trong chat): dòng thêm có `id` tạm âm; `deleted` mang bản trước khi xoá. */
export interface TouchedEntry {
  readonly change: DraftChange;
  readonly entry: DraftEntry;
}

export type ApplyDraftFailure =
  | { readonly ok: false; readonly error: "too_many_operations"; readonly max: number }
  | { readonly ok: false; readonly error: "future_date"; readonly dates: readonly VnDate[] }
  | { readonly ok: false; readonly error: "invalid_date"; readonly index: number }
  | { readonly ok: false; readonly error: "unknown_entry"; readonly index: number }
  | { readonly ok: false; readonly error: "invalid_entry"; readonly index: number; readonly code: DraftEntryIssueCode }
  | { readonly ok: false; readonly error: "too_many_entries"; readonly date: VnDate; readonly max: number };

export interface ApplyDraftSuccess {
  readonly ok: true;
  /** Ngày bị chạm, tăng dần (ngày đích của add/update, ngày nguồn của update/delete). */
  readonly touchedDates: readonly VnDate[];
  /** Mỗi dòng bị chạm một lần, theo thứ tự chạm đầu tiên. */
  readonly touched: readonly TouchedEntry[];
  /** Nháp mới của mọi ngày bị chạm (dòng mới có `id` âm), theo ngày rồi `position`. */
  readonly days: ReadonlyArray<{ readonly date: VnDate; readonly entries: readonly DraftEntry[] }>;
  /** Ngày của thao tác cuối cùng (bảng ngày nhảy tới đó). */
  readonly focusDate: VnDate;
}

export type ApplyDraftResult = ApplyDraftSuccess | ApplyDraftFailure;

/**
 * Áp các thao tác của một lượt (095 D-3): **tất cả hoặc không**. `current` = nháp hiện tại của mọi ngày có thể bị chạm; `visibleIds` = id
 * các dòng đã gửi cho AI trong prompt (chỉ được sửa/xoá các dòng đó). Kiểm theo thứ tự: > 30 thao tác → `too_many_operations`; mọi ngày
 * đúng dạng mà sau hôm nay → `future_date` (đủ danh sách, tăng dần); rồi từng thao tác: ngày sai dạng → `invalid_date`, `entryId` lạ (hoặc
 * đã bị xoá trước đó trong lượt) → `unknown_entry`, dòng sai → `invalid_entry`; cuối cùng ngày nào quá 30 dòng → `too_many_entries`.
 * Dòng thêm (hoặc đổi sang ngày khác) xếp cuối ngày đích. (206 AC-9) Lượt vừa xoá một dòng chưa rõ đã ghi vừa thêm dòng cùng ticket thì dòng thêm
 * cũng chưa rõ: AI viết lại dòng không được làm mất dấu. Thuần.
 */
export function applyDraftOperations(current: readonly DraftEntry[], visibleIds: ReadonlySet<number>, ops: readonly DraftOperation[], ctx: ApplyDraftContext): ApplyDraftResult {
  if (ops.length > MAX_DRAFT_OPERATIONS) return { ok: false, error: "too_many_operations", max: MAX_DRAFT_OPERATIONS };

  const future = new Set<VnDate>();
  for (const op of ops) {
    if (op.op === "delete") continue;
    const date = parseVnDate(op.entry.date);
    if (date !== null && date > ctx.today) future.add(date);
  }
  if (future.size > 0) return { ok: false, error: "future_date", dates: [...future].sort() };

  const state = new Map<number, DraftEntry>(current.map((e) => [e.id, e]));
  const original = new Map<number, DraftEntry>(current.map((e) => [e.id, e]));
  const touchedOrder: number[] = [];
  const touchedDates = new Set<VnDate>();
  const touch = (id: number, date: VnDate) => {
    if (!touchedOrder.includes(id)) touchedOrder.push(id);
    touchedDates.add(date);
  };
  const nextPosition = (date: VnDate): number => {
    let max = -1;
    for (const e of state.values()) if (e.date === date && e.position > max) max = e.position;
    return max + 1;
  };
  let tempId = 0;
  let focusDate: VnDate | null = null;

  // 206 AC-9: dòng chưa rõ bị xoá, hay bị đổi ticket hoặc giờ, thì việc của nó có thể đã sang dòng khác trong cùng lượt (viết lại, gộp, tách, đổi
  // ticket). Dòng thêm vào ngày đó, và dòng cùng ticket, mang dấu theo: đánh dấu thừa chỉ tốn một lần xác nhận, sót thì ghi trùng.
  const reworked = ops.flatMap((op) => {
    if (op.op === "add") return [];
    const before = original.get(op.entryId);
    if (before?.uncertain !== true) return [];
    return op.op === "delete" || op.entry.logTicket !== before.logTicket || op.entry.durationMinutes !== before.durationMinutes ? [before] : [];
  });
  const unsureTickets = new Set(reworked.map((e) => e.logTicket));
  const unsureDates = new Set(reworked.map((e) => e.date));
  // Ticket đã gửi đi theo dấu: của dòng viết lại cùng ticket, không thì cùng ngày.
  const sentOf = (ticket: string | null, date: VnDate): { uncertainTicket: string | null } => ({
    uncertainTicket: (reworked.find((e) => e.logTicket === ticket) ?? reworked.find((e) => e.date === date))?.uncertainTicket ?? null,
  });

  for (const [index, op] of ops.entries()) {
    if (op.op !== "add" && (!visibleIds.has(op.entryId) || !state.has(op.entryId))) return { ok: false, error: "unknown_entry", index };
    if (op.op === "delete") {
      const before = state.get(op.entryId)!;
      state.delete(op.entryId);
      touch(op.entryId, before.date);
      focusDate = before.date;
      continue;
    }
    const date = parseVnDate(op.entry.date);
    if (date === null) return { ok: false, error: "invalid_date", index };
    const parsed = parseDraftEntry(op.entry);
    if (!parsed.ok) return { ok: false, error: "invalid_entry", index, code: parsed.issues[0]!.code };
    const value = parsed.value;
    const dateGuessed = op.entry.dateGuessed;
    const aiOrigin: AiOrigin = { ...ctx.origin, aiEntry: { date, ...value } };
    const fresh = ticketSourceOf(value.logTicket, ctx);
    if (op.op === "add") {
      tempId -= 1;
      state.set(tempId, { id: tempId, date, position: nextPosition(date), ...value, ticketSource: fresh, aiOrigin, dateGuessed, held: false, ...(unsureTickets.has(value.logTicket) || unsureDates.has(date) ? { uncertain: true, ...sentOf(value.logTicket, date) } : { uncertain: false }) });
      touch(tempId, date);
    } else {
      const before = state.get(op.entryId)!;
      const ticketSource = aiUpdateTicketSourceOf(value.logTicket, before, fresh);
      const position = before.date === date ? before.position : nextPosition(date);
      // 099 D-2: AI sửa dòng đã có nguồn gốc AI → giữ đề xuất đầu tiên; các trường gốc vẫn là của lần sửa này (G3 không đổi nghĩa).
      const updatedOrigin: AiOrigin = before.aiOrigin === null ? aiOrigin : { ...aiOrigin, firstProposal: firstProposalOf(before.aiOrigin) };
      state.set(op.entryId, { id: op.entryId, date, position, ...value, ticketSource, aiOrigin: updatedOrigin, dateGuessed, held: before.held, ...(before.uncertain ? { uncertain: true, uncertainTicket: before.uncertainTicket ?? null } : unsureTickets.has(value.logTicket) ? { uncertain: true, ...sentOf(value.logTicket, date) } : { uncertain: false }) });
      touch(op.entryId, before.date);
      touch(op.entryId, date);
    }
    focusDate = date;
  }

  const dates = [...touchedDates].sort();
  const days = dates.map((date) => ({ date, entries: [...state.values()].filter((e) => e.date === date).sort(compareEntries) }));
  for (const day of days) {
    if (day.entries.length > DRAFT_LIMITS.entriesPerDay) return { ok: false, error: "too_many_entries", date: day.date, max: DRAFT_LIMITS.entriesPerDay };
  }
  const touched: TouchedEntry[] = touchedOrder.map((id) => {
    const after = state.get(id);
    if (after === undefined) return { change: "deleted", entry: original.get(id)! };
    return { change: original.has(id) ? "updated" : "added", entry: after };
  });
  // Mọi lượt thành công có ≥ 1 thao tác (lượt rỗng được application coi như `clarify`), nên `focusDate` luôn có.
  if (focusDate === null) throw new Error("applyDraftOperations cần ít nhất một thao tác");
  return { ok: true, touchedDates: dates, touched, days, focusDate };
}

/**
 * Nguồn ticket của dòng AI `update` (095 D-2): ticket không đổi → giữ nguồn cũ (như `manualTicketSourceOf`), để ticket người dùng gõ từ
 * tin đã trôi khỏi 6 tin gần nhất (hoặc tự gõ trên bảng) không bị đổi thành `outside`; riêng nguồn cũ `outside` thì lấy nguồn tính lại
 * (người dùng vừa gõ khoá đó, hoặc bộ rule mới có nó). Ticket đổi → nguồn tính lại. Thuần.
 */
function aiUpdateTicketSourceOf(ticket: string | null, before: DraftEntry, fresh: TicketSource | null): TicketSource | null {
  if (ticket === null || before.logTicket !== ticket || before.ticketSource === null || before.ticketSource === "outside") return fresh;
  return before.ticketSource;
}
