import { quoteStatesDate } from "./day-words.ts";
import type { DraftEntryFields, DraftEntry } from "./worklog-draft.ts";
import type { DraftOperation } from "./draft-operation.ts";
import { parseVnDate, type VnDate } from "./vn-date.ts";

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

export interface ResolveDraftDatesContext {
  /** Ngày của bảng nháp đang mở: ngày đoán mặc định. */
  readonly boardDate: VnDate;
  /** Ngày VN gửi tin. */
  readonly sentOn: VnDate;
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
    return dateQuote !== null && date !== null && quoteStatesDate(dateQuote, date, ctx.dateTexts, ctx.sentOn);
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
