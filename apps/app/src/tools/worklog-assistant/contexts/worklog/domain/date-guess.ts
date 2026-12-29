import type { DraftEntryFields, DraftEntry } from "./worklog-draft.ts";
import type { DraftOperation } from "./draft-operation.ts";
import { addVnDays, parseVnDate, type VnDate } from "./vn-date.ts";
import { isWorkday } from "./worklog-calendar.ts";

/**
 * Ngày đoán (202, ADR-0046 "Bổ sung 202"): ngày của dòng nháp do tool tự chọn vì người dùng không nói. AI chỉ trích chữ nói ngày
 * (`dateQuote`); code kiểm chữ đó có thật rồi mới coi ngày là rõ. Thuần.
 */

/** Dòng trong thao tác của AI, chưa chốt ngày. `dateQuote`: chữ trích; `null` = AI nói người dùng không nêu ngày; vắng = AI bỏ sót khoá. */
export interface AiDraftEntry extends DraftEntryFields {
  readonly date: string;
  readonly dateQuote?: string | null;
}

/** Thao tác AI trả, chưa chốt ngày. */
export type AiDraftOperation =
  | { readonly op: "add"; readonly entry: AiDraftEntry }
  | { readonly op: "update"; readonly entryId: number; readonly entry: AiDraftEntry }
  | { readonly op: "delete"; readonly entryId: number };

/** Dài nhất của chữ trích (code point): dài hơn thì AI đang trích cả câu, không phải chữ nói ngày. */
export const MAX_DATE_QUOTE_LENGTH = 100;

const normalized = (s: string): string => s.normalize("NFC").replace(/\s+/gu, " ").trim();
const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Chữ trích có thật trong lời người dùng: không phân biệt hoa thường, gộp khoảng trắng, bỏ dấu câu bao ngoài, đứng riêng (không nằm trong một từ dài hơn). */
export function dateQuoteFound(quote: string, texts: readonly string[]): boolean {
  const phrase = normalized(quote).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  if (phrase === "" || [...phrase].length > MAX_DATE_QUOTE_LENGTH) return false;
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(phrase)}(?![\\p{L}\\p{N}])`, "iu");
  return texts.some((t) => re.test(normalized(t)));
}

export interface ResolveDraftDatesContext {
  /** Ngày của bảng nháp đang mở: ngày đoán mặc định. */
  readonly boardDate: VnDate;
  /** Tin người dùng được phép làm chứng cho ngày: tin đang gửi và các tin gửi cùng ngày. */
  readonly dateTexts: readonly string[];
  /** Các dòng AI đã thấy. */
  readonly visible: ReadonlyMap<number, Pick<DraftEntry, "date" | "dateGuessed">>;
}

/**
 * Chốt ngày của từng thao tác (202 D-2). Trích có thật → ngày AI, rõ. `null` → `add` vào ngày của bảng (đoán), `update` giữ ngày và dấu cũ.
 * Trích không có thật hoặc thiếu khoá → ngày AI; là đoán, trừ `update` không đổi ngày thì giữ dấu cũ. `entryId` lạ được trả nguyên để
 * `applyDraftOperations` báo lỗi. Nhiều `update` cùng một dòng: lần sau tính tiếp từ lần trước.
 */
export function resolveDraftDates(ops: readonly AiDraftOperation[], ctx: ResolveDraftDatesContext): DraftOperation[] {
  const state = new Map(ctx.visible);
  return ops.map((op): DraftOperation => {
    if (op.op === "delete") return op;
    const { dateQuote, ...fields } = op.entry;
    const stated = typeof dateQuote === "string" && dateQuoteFound(dateQuote, ctx.dateTexts);
    if (op.op === "add") {
      return { op: "add", entry: { ...fields, date: dateQuote === null ? ctx.boardDate : fields.date, dateGuessed: !stated } };
    }
    const before = state.get(op.entryId);
    if (before === undefined) return { op: "update", entryId: op.entryId, entry: { ...fields, dateGuessed: !stated } };
    const date = dateQuote === null ? before.date : fields.date;
    const dateGuessed = stated ? false : date === before.date ? before.dateGuessed : true;
    const parsed = parseVnDate(date);
    if (parsed !== null) state.set(op.entryId, { date: parsed, dateGuessed });
    return { op: "update", entryId: op.entryId, entry: { ...fields, date, dateGuessed } };
  });
}

/** Tối đa số ngày lùi khi tìm ngày làm việc liền trước. */
export const SUGGESTED_DATE_LOOKBACK_DAYS = 31;

/**
 * Ngày cho nút "Chuyển sang …" (202 AC-12): đang đoán đúng ngày gửi tin → ngày làm việc liền trước (bỏ T7, CN, ngày nghỉ của người dùng;
 * không có trong 31 ngày → hôm trước); đang đoán ngày khác → ngày gửi tin.
 */
export function suggestedDateOf(date: VnDate, sentOn: VnDate, daysOff: ReadonlySet<VnDate>): VnDate {
  if (date !== sentOn) return sentOn;
  for (let n = 1; n <= SUGGESTED_DATE_LOOKBACK_DAYS; n += 1) {
    const d = addVnDays(sentOn, -n);
    if (isWorkday(d) && !daysOff.has(d)) return d;
  }
  return addVnDays(sentOn, -1);
}

/** Các dòng bị đoán vào cùng một ngày ở một lượt chat (lưu trong payload tin AI). */
export interface DateGuess {
  readonly date: VnDate;
  readonly suggestedDate: VnDate;
  readonly entryIds: readonly number[];
}

/** Gom các dòng vừa bị đoán theo ngày, tăng dần. */
export function dateGuessesOf(guessed: ReadonlyArray<Pick<DraftEntry, "id" | "date">>, sentOn: VnDate, daysOff: ReadonlySet<VnDate>): DateGuess[] {
  const byDate = new Map<VnDate, number[]>();
  for (const e of guessed) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e.id]);
  return [...byDate].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, entryIds]) => ({ date, suggestedDate: suggestedDateOf(date, sentOn, daysOff), entryIds }));
}
