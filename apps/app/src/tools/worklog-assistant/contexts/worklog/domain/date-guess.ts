import { foldVietnamese, quoteStatesDate } from "./day-words.ts";
import type { DraftEntryFields, DraftEntry } from "./worklog-draft.ts";
import type { DraftOperation } from "./draft-operation.ts";
import { addVnDays, parseVnDate, type VnDate } from "./vn-date.ts";
import { isWorkday } from "./worklog-calendar.ts";

/**
 * Ngày đoán (202, ADR-0046 "Bổ sung 202"): ngày của dòng nháp do tool tự chọn vì người dùng không nói. AI chỉ trích chữ nói ngày
 * (`dateQuote`); code kiểm chữ đó có thật, là chữ chỉ ngày và khớp ngày AI chọn rồi mới coi ngày là rõ. Thuần.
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

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Chữ trích có thật trong lời người dùng: không phân biệt hoa thường và dấu, bỏ dấu câu bao ngoài, đứng riêng (không nằm trong từ hay mã dài hơn, vd "28" của "SM-28"). */
export function dateQuoteFound(quote: string, texts: readonly string[]): boolean {
  const phrase = foldVietnamese(quote).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  if (phrase === "" || [...phrase].length > MAX_DATE_QUOTE_LENGTH) return false;
  const re = new RegExp(`(?<![\\p{L}\\p{N}-])${escapeRegExp(phrase)}(?![\\p{L}\\p{N}-])`, "u");
  return texts.some((t) => re.test(foldVietnamese(t)));
}

export interface ResolveDraftDatesContext {
  /** Ngày của bảng nháp đang mở: ngày đoán mặc định. */
  readonly boardDate: VnDate;
  /** Ngày VN gửi tin. */
  readonly sentOn: VnDate;
  /** Gửi trước 04:00: "hôm nay", "hôm qua" không đủ rõ. */
  readonly beforeDawn: boolean;
  /** Lời người dùng được làm chứng cho ngày (`promptDateTexts`). */
  readonly dateTexts: readonly string[];
  /** Các dòng AI đã thấy. */
  readonly visible: ReadonlyMap<number, Pick<DraftEntry, "date" | "dateGuessed">>;
  /** AI bỏ sót khoá `dateQuote`: `false` (app thật) = là đoán. `true` chỉ ở app fake, cho kịch bản không thử ngày đoán. */
  readonly trustMissingQuote: boolean;
}

/**
 * Chốt ngày của từng thao tác (202 D-2). Trích có thật, là chữ chỉ ngày và khớp ngày AI → ngày AI, rõ. `null` ở `add` → ngày của bảng, đoán;
 * `null` ở `update` của dòng ngày rõ → giữ ngày cũ. Còn lại → ngày AI; là đoán, trừ `update` không đổi ngày thì giữ dấu cũ. `entryId` lạ được
 * trả nguyên để `applyDraftOperations` báo lỗi. Nhiều `update` cùng một dòng: lần sau tính tiếp từ lần trước.
 */
export function resolveDraftDates(ops: readonly AiDraftOperation[], ctx: ResolveDraftDatesContext): DraftOperation[] {
  const state = new Map(ctx.visible);
  const isStated = ({ date: raw, dateQuote }: AiDraftEntry): boolean => {
    if (dateQuote === undefined) return ctx.trustMissingQuote;
    const date = parseVnDate(raw);
    return dateQuote !== null && date !== null && dateQuoteFound(dateQuote, ctx.dateTexts) && quoteStatesDate(dateQuote, date, { sentOn: ctx.sentOn, relativeIsClear: !ctx.beforeDawn });
  };
  return ops.map((op): DraftOperation => {
    if (op.op === "delete") return op;
    const { dateQuote, ...fields } = op.entry;
    const stated = isStated(op.entry);
    if (op.op === "add") {
      return { op: "add", entry: { ...fields, date: dateQuote === null ? ctx.boardDate : fields.date, dateGuessed: !stated } };
    }
    const before = state.get(op.entryId);
    if (before === undefined) return { op: "update", entryId: op.entryId, entry: { ...fields, dateGuessed: !stated } };
    const keepsDate = dateQuote === null && (!before.dateGuessed || parseVnDate(fields.date) === null);
    const date = keepsDate ? before.date : fields.date;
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
