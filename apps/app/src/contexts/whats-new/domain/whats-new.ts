import { describeForbiddenHit, forbiddenTermsIn } from "./forbidden-terms.ts";

/**
 * Có gì mới (122, ADR-0059): Mục, Mục nháp, Đợt phát hành và luật của chúng. Thuần: không I/O, không zod.
 * Hàm luật trả danh sách vấn đề (chuỗi tiếng Việt ngắn, không lặp lại cả nội dung), không ném.
 */

export const WHATS_NEW_AUDIENCES = ["everyone", "admin"] as const;
/** Đối tượng của mục: `everyone` = mọi người có tool của mục (với `app`: mọi tài khoản); `admin` = chỉ admin. */
export type WhatsNewAudience = (typeof WHATS_NEW_AUDIENCES)[number];

export const WHATS_NEW_ENTRY_KINDS = ["feature", "fix"] as const;
/** Loại mục: tính năng / sửa lỗi. */
export type WhatsNewEntryKind = (typeof WHATS_NEW_ENTRY_KINDS)[number];

/** Mục Có gì mới. `tool` = `app` hoặc id tool cấp được; danh sách hợp lệ do nền tảng truyền vào như dữ liệu (`WHATS_NEW_TOOLS`). */
export interface WhatsNewEntry {
  readonly tool: string;
  readonly audience: WhatsNewAudience;
  readonly kind: WhatsNewEntryKind;
  readonly text: string;
}

/** Mục nháp có ghi chú (1–3 mục). */
export interface WhatsNewNoteDraft {
  readonly entries: readonly WhatsNewEntry[];
}

/** Mục nháp không có note: lý do không hiện cho người dùng, không kiểm từ cấm. */
export interface WhatsNewNoNoteDraft {
  readonly noNote: string;
}

/** Mục nháp Có gì mới (`whats-new.json` trong thư mục spec của story; số story lấy từ tên thư mục). */
export type WhatsNewDraft = WhatsNewNoteDraft | WhatsNewNoNoteDraft;

export const hasNote = (draft: WhatsNewDraft): draft is WhatsNewNoteDraft => "entries" in draft;

/** Mục nháp kèm số story của nó. */
export interface WhatsNewStoryDraft {
  readonly story: string;
  readonly draft: WhatsNewDraft;
}

/** Đợt phát hành (`<id>.json` trong thư mục đợt của workspace app). `publish` = cờ phát hành (`false` = bỏ qua). */
export interface WhatsNewBatch {
  readonly id: string;
  readonly date: string;
  readonly publish: boolean;
  readonly stories: readonly string[];
  readonly entries: readonly WhatsNewEntry[];
}

export const WHATS_NEW_TEXT_MIN = 10;
export const WHATS_NEW_TEXT_MAX = 200;
export const WHATS_NEW_NO_NOTE_MIN = 10;
export const WHATS_NEW_NO_NOTE_MAX = 300;
export const WHATS_NEW_DRAFT_ENTRIES_MAX = 3;
export const WHATS_NEW_BATCH_ENTRIES_MAX = 6;
export const WHATS_NEW_BATCH_ID_MAX = 60;

/** Số ký tự (code point), không phải đơn vị UTF-16. */
const lengthOf = (s: string): number => Array.from(s).length;

/** Luật một dòng chung cho `text` và lý do `noNote`. */
function lineProblems(value: string, min: number, max: number): string[] {
  const problems: string[] = [];
  if (value !== value.trim()) problems.push("có khoảng trắng đầu/cuối");
  if (/[\n\r\t]/.test(value)) problems.push("phải là một dòng (không xuống dòng, không tab)");
  const n = lengthOf(value);
  if (n < min) problems.push(`ngắn hơn ${min} ký tự (${n})`);
  if (n > max) problems.push(`dài hơn ${max} ký tự (${n})`);
  return problems;
}

/** Luật `text` của mục: một dòng, 10–200 ký tự, không `` ` ``/`<`/`>`, không từ cấm. */
export function entryTextProblems(text: string): string[] {
  const problems = lineProblems(text, WHATS_NEW_TEXT_MIN, WHATS_NEW_TEXT_MAX);
  const markup = [..."`<>"].filter((ch) => text.includes(ch));
  if (markup.length > 0) problems.push(`có ký tự không cho phép ${markup.map((c) => `"${c}"`).join(", ")}`);
  for (const hit of forbiddenTermsIn(text)) problems.push(`từ cấm ${describeForbiddenHit(hit)}`);
  return problems;
}

/** Luật lý do không có note: một dòng, 10–300 ký tự (không kiểm từ cấm). */
export function noNoteReasonProblems(reason: string): string[] {
  return lineProblems(reason, WHATS_NEW_NO_NOTE_MIN, WHATS_NEW_NO_NOTE_MAX);
}

const STORY_NUMBER = /^\d{3}[a-z]?$/;
/** Số story: ba chữ số, có thể thêm một chữ thường (`120a`). */
export const isStoryNumber = (s: string): boolean => STORY_NUMBER.test(s);

/** Số story từ tên thư mục story (`122-whats-new-format` → `122`, `120a-x` → `120a`); không khớp → `null`. */
export function storyNumberOfDir(dirName: string): string | null {
  return /^(\d{3}[a-z]?)-/.exec(dirName)?.[1] ?? null;
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` là ngày lịch có thật (tính thuần, không dùng `Date`). */
export function isCalendarDate(date: string): boolean {
  const m = DATE.exec(date);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1) return false;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1] ?? 0;
  return d <= days;
}

const BATCH_ID = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Luật dạng `id` đợt: `YYYY-MM-DD-<slug>` chữ thường/số/gạch, ≤ 60 ký tự. Khớp với `date` kiểm ở `batchProblems`. */
export function batchIdProblems(id: string): string[] {
  const problems: string[] = [];
  if (!BATCH_ID.test(id)) problems.push("phải dạng YYYY-MM-DD-<chữ thường, số, gạch nối>");
  if (lengthOf(id) > WHATS_NEW_BATCH_ID_MAX) problems.push(`dài hơn ${WHATS_NEW_BATCH_ID_MAX} ký tự`);
  return problems;
}

/** Luật `date` đợt. */
export function batchDateProblems(date: string): string[] {
  return isCalendarDate(date) ? [] : ["phải là ngày có thật dạng YYYY-MM-DD"];
}

/**
 * Luật chéo trường của đợt (sau khi từng trường đã đúng kiểu): 10 ký tự đầu `id` = `date`; số story đúng dạng, không trùng;
 * `publish: true` cần ≥ 1 mục. Mỗi vấn đề có tiền tố đường dẫn trường (`id: …`, `stories[1]: …`).
 */
export function batchProblems(batch: WhatsNewBatch): string[] {
  const problems: string[] = [];
  if (BATCH_ID.test(batch.id) && batch.id.slice(0, 10) !== batch.date) problems.push(`id: 10 ký tự đầu phải bằng date "${batch.date}"`);
  const seen = new Set<string>();
  batch.stories.forEach((s, i) => {
    if (!isStoryNumber(s)) problems.push(`stories[${i}]: số story phải dạng NNN hoặc NNNa`);
    else if (seen.has(s)) problems.push(`stories[${i}]: story "${s}" bị trùng`);
    seen.add(s);
  });
  if (batch.publish && batch.entries.length === 0) problems.push("entries: đợt phát hành cần ít nhất 1 mục");
  return problems;
}
