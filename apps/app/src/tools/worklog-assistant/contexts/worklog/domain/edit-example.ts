import type { VnDate } from "./vn-date.ts";
import { firstProposalOf, type DraftEntry, type DraftEntryValue, type DraftRuleRow, type DraftRuleSet } from "./worklog-draft.ts";

/**
 * Ví dụ sửa (099 D-3, ADR-0046 bổ sung 099): một lần chính người dùng sửa nháp AI rồi log, dùng làm few-shot cho các lượt chat sau.
 * Thuần: không I/O, không đồng hồ.
 */

/** Tối đa ví dụ giữ mỗi người (mọi bộ cộng lại); thêm ví dụ thứ 51 xoá ví dụ cũ nhất (099 Câu hỏi 1). */
export const MAX_EDIT_EXAMPLES = 50;
/** Tối đa ví dụ gửi kèm mỗi lượt chat (099 Câu hỏi 2). */
export const PROMPT_EXAMPLES = 10;
/** Ngân sách riêng của khoá `examples` trong prompt (đơn vị UTF-16 của `JSON.stringify`), ngoài trần 100 000 của `drafts`. */
export const PROMPT_MAX_EXAMPLE_CHARS = 20_000;

/** Bốn trường so sánh của một ví dụ, theo thứ tự cột. */
export const EDIT_EXAMPLE_FIELDS = ["logTicket", "workRef", "durationMinutes", "description"] as const;
export type EditExampleField = (typeof EDIT_EXAMPLE_FIELDS)[number];

/** Bản đã log của một ví dụ: nội dung + ngày worklog. */
export interface LoggedExampleEntry extends DraftEntryValue {
  readonly date: VnDate;
}

/** Nội dung một ví dụ chưa lưu (chưa có id, chủ do application gắn). */
export interface EditExampleContent {
  readonly ruleSetId: number;
  readonly ruleVersion: number;
  /** Câu chat gốc của đề xuất đầu tiên. */
  readonly userText: string;
  /** Bản AI soạn đầu tiên (không ngày). */
  readonly aiEntry: DraftEntryValue;
  readonly logged: LoggedExampleEntry;
  /** ISO UTC. */
  readonly createdAt: string;
}

/** Ví dụ đã lưu. */
export interface EditExample extends EditExampleContent {
  readonly id: number;
  readonly ownerUserId: number;
}

/** Một phần tử khoá `examples` của prompt (099 D-6): không id, ngày, model hay bộ rule. */
export interface PromptEditExample {
  readonly message: string;
  readonly aiDraft: DraftEntryValue;
  readonly logged: DraftEntryValue;
}

const fieldsOf = (v: DraftEntryValue): DraftEntryValue => ({ logTicket: v.logTicket, workRef: v.workRef, durationMinutes: v.durationMinutes, description: v.description });

/** Trường đã đổi giữa bản AI soạn đầu tiên và bản đã log, theo thứ tự `logTicket`, `workRef`, `durationMinutes`, `description` (ngày không so). */
export function changedFieldsOf(example: Pick<EditExampleContent, "aiEntry" | "logged">): EditExampleField[] {
  return EDIT_EXAMPLE_FIELDS.filter((f) => example.aiEntry[f] !== example.logged[f]);
}

const ticketKeysOf = (rows: readonly DraftRuleRow[]): Set<string> => {
  const out = new Set<string>();
  for (const row of rows) {
    if (row.defaultLogTicket !== null) out.add(JSON.stringify(["default", row.project, row.defaultLogTicket]));
    for (const w of row.workTypeTickets) out.add(JSON.stringify(["workType", row.project, w.workType, w.ticket]));
  }
  return out;
};
const patternKeysOf = (rows: readonly DraftRuleRow[]): Set<string> => new Set(rows.flatMap((row) => row.referencePatterns.map((p) => JSON.stringify([row.project, p]))));
const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => a.size === b.size && [...a].every((k) => b.has(k));

/**
 * Ánh xạ tương thích (099 D-3, Câu hỏi 4): tập (dự án, ticket mặc định | loại việc → ticket) và tập (dự án, mẫu tham chiếu) của hai bảng
 * bằng nhau, không phân biệt thứ tự. Bỏ qua instruction, dấu hiệu nhận diện, kiểu A/B.
 */
export function ruleMappingsCompatible(a: readonly DraftRuleRow[], b: readonly DraftRuleRow[]): boolean {
  return sameSet(ticketKeysOf(a), ticketKeysOf(b)) && sameSet(patternKeysOf(a), patternKeysOf(b));
}

/**
 * Ví dụ sửa của một dòng vừa log (099 D-3), hoặc `null` khi không có gì để học: dòng không do AI soạn; đề xuất đầu tiên không gắn bộ rule;
 * bộ đang dùng `null` hoặc khác bộ của đề xuất đầu tiên; bảng của phiên bản đầu không đọc được (`firstRules` `null`) hoặc không tương
 * thích với bộ đang dùng; không trường nào đổi (chỉ đổi ngày cũng tính là không đổi). `entry` là dòng nháp đúng lúc log. Thuần.
 */
export function editExampleOf(entry: DraftEntry, firstRules: readonly DraftRuleRow[] | null, activeRules: DraftRuleSet | null, at: string): EditExampleContent | null {
  if (entry.aiOrigin === null) return null;
  const first = firstProposalOf(entry.aiOrigin);
  if (first.ruleSetId === null || first.ruleVersion === null) return null;
  if (activeRules === null || activeRules.ruleSetId !== first.ruleSetId) return null;
  if (firstRules === null || !ruleMappingsCompatible(firstRules, activeRules.rows)) return null;
  const content: EditExampleContent = {
    ruleSetId: first.ruleSetId,
    ruleVersion: first.ruleVersion,
    userText: first.userText,
    aiEntry: fieldsOf(first.aiEntry),
    logged: { date: entry.date, ...fieldsOf(entry) },
    createdAt: at,
  };
  return changedFieldsOf(content).length === 0 ? null : content;
}

/** Dạng prompt của một ví dụ (099 D-6). */
export function promptEditExampleOf(example: Pick<EditExampleContent, "userText" | "aiEntry" | "logged">): PromptEditExample {
  return { message: example.userText, aiDraft: fieldsOf(example.aiEntry), logged: fieldsOf(example.logged) };
}

/**
 * Ví dụ gửi kèm một lượt (099 D-3/D-6): từ `examples` (mới → cũ, đã lọc theo chủ và bộ đang dùng) lấy tối đa 10 ví dụ mới nhất mà
 * `usable` nhận; `JSON.stringify` của mảng vượt 20 000 ký tự thì bỏ ví dụ cũ nhất tới khi vừa (một ví dụ một mình vẫn quá thì bỏ luôn).
 * Trả theo thứ tự cũ → mới. Thuần.
 */
export function examplesForPrompt(examples: readonly EditExample[], usable: (example: EditExample) => boolean): PromptEditExample[] {
  const picked: PromptEditExample[] = [];
  for (const ex of examples) {
    if (picked.length >= PROMPT_EXAMPLES) break;
    if (usable(ex)) picked.push(promptEditExampleOf(ex));
  }
  const ordered = picked.reverse();
  while (ordered.length > 0 && JSON.stringify(ordered).length > PROMPT_MAX_EXAMPLE_CHARS) ordered.shift();
  return ordered;
}
