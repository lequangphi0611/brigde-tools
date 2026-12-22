import { z } from "zod";
import {
  WHATS_NEW_AUDIENCES,
  WHATS_NEW_BATCH_ENTRIES_MAX,
  WHATS_NEW_DRAFT_ENTRIES_MAX,
  WHATS_NEW_ENTRY_KINDS,
  type WhatsNewBatch,
  type WhatsNewDraft,
  batchDateProblems,
  batchIdProblems,
  batchProblems,
  entryTextProblems,
  isStoryNumber,
  noNoteReasonProblems,
} from "../domain/whats-new.ts";

/**
 * Bộ đọc nội dung file Có gì mới (122, D-5; ADR-0059): zod kiểm dạng (strict: trường thừa là lỗi), luật gọi từ domain.
 * Dùng chung cho test toàn repo (`scripts/whats-new/`) và server (125). Không ném: JSON hỏng → `invalid_json`.
 * Mỗi vấn đề có dạng `<đường dẫn trường>: <mô tả>` (gốc = `(gốc)`), không lặp lại nội dung file.
 */
export type WhatsNewParseResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly problems: readonly string[] };

type Ctx = z.RefinementCtx;
const addAll = (ctx: Ctx, problems: readonly string[]): void => {
  for (const message of problems) ctx.addIssue({ code: "custom", message });
};

const typeError = (expected: string) => (iss: { input?: unknown }) => (iss.input === undefined ? "thiếu trường" : `phải là ${expected}`);

const str = () => z.string({ error: typeError("chuỗi") });

/** Giá trị sai được nêu lại trong thông báo: tối đa 40 ký tự (code point), dài hơn thì cắt + `…`. */
const ECHO_MAX = 40;
const clip = (value: string): string => {
  const chars = Array.from(value);
  return chars.length > ECHO_MAX ? `${chars.slice(0, ECHO_MAX).join("")}…` : value;
};

/** Mục không phải object → thông báo tiếng Việt (zod mặc định tiếng Anh); trường thừa vẫn do `problemsOf` dựng từ `keys`. */
const objectError = (iss: { code?: string; input?: unknown }) =>
  iss.code === "invalid_type" ? (iss.input === undefined ? "thiếu trường" : "phải là object") : undefined;

function entrySchema(knownTools: readonly string[]) {
  return z.strictObject({
    tool: str().refine((t) => knownTools.includes(t), { error: (iss) => `tool "${clip(String(iss.input))}" không hợp lệ (hợp lệ: ${knownTools.join(", ")})` }),
    audience: z.enum(WHATS_NEW_AUDIENCES, { error: typeError(WHATS_NEW_AUDIENCES.join(" | ")) }),
    kind: z.enum(WHATS_NEW_ENTRY_KINDS, { error: typeError(WHATS_NEW_ENTRY_KINDS.join(" | ")) }),
    text: str().superRefine((text, ctx) => addAll(ctx, entryTextProblems(text))),
  }, { error: objectError });
}

const entriesSchema = (knownTools: readonly string[], min: number, max: number) =>
  z
    .array(entrySchema(knownTools), { error: typeError("mảng") })
    .min(min, { error: `cần ít nhất ${min} mục` })
    .max(max, { error: `tối đa ${max} mục` });

function draftSchemas(knownTools: readonly string[]) {
  return {
    note: z.strictObject({ entries: entriesSchema(knownTools, 1, WHATS_NEW_DRAFT_ENTRIES_MAX) }),
    noNote: z.strictObject({ noNote: str().superRefine((reason, ctx) => addAll(ctx, noNoteReasonProblems(reason))) }),
  };
}

function batchSchema(knownTools: readonly string[]) {
  return z.strictObject({
    id: str().superRefine((id, ctx) => addAll(ctx, batchIdProblems(id))),
    date: str().superRefine((date, ctx) => addAll(ctx, batchDateProblems(date))),
    publish: z.boolean({ error: typeError("true hoặc false") }),
    stories: z
      .array(
        str().refine(isStoryNumber, { error: "số story phải dạng NNN hoặc NNNa" }),
        { error: typeError("mảng") },
      )
      .min(1, { error: "cần ít nhất 1 story" }),
    entries: entriesSchema(knownTools, 0, WHATS_NEW_BATCH_ENTRIES_MAX),
  });
}

/** `entries[1].text` từ đường dẫn của zod; rỗng → `(gốc)`. */
function pathOf(path: readonly PropertyKey[]): string {
  const out = path.map((k, i) => (typeof k === "number" ? `[${k}]` : `${i === 0 ? "" : "."}${String(k)}`)).join("");
  return out === "" ? "(gốc)" : out;
}

function problemsOf(error: z.ZodError): string[] {
  return error.issues.flatMap((iss) =>
    iss.code === "unrecognized_keys" ? iss.keys.map((k) => `${pathOf(iss.path)}: trường thừa "${k}"`) : [`${pathOf(iss.path)}: ${iss.message}`],
  );
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text.replace(/^\uFEFF/, "")) as unknown };
  } catch {
    return { ok: false };
  }
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const INVALID_JSON = { ok: false, problems: ["invalid_json"] } as const;
const NOT_OBJECT = { ok: false, problems: ["(gốc): phải là object"] } as const;

/** Đọc nội dung `whats-new.json` của một story: `{ entries: [1–3 mục] }` hoặc `{ noNote: "<lý do>" }` (đúng một khoá). */
export function parseWhatsNewDraft(text: string, knownTools: readonly string[]): WhatsNewParseResult<WhatsNewDraft> {
  const json = parseJson(text);
  if (!json.ok) return INVALID_JSON;
  if (!isPlainObject(json.value)) return NOT_OBJECT;
  const hasEntries = "entries" in json.value;
  if (hasEntries === "noNote" in json.value) return { ok: false, problems: ["(gốc): cần đúng một trong hai trường entries, noNote"] };
  const schemas = draftSchemas(knownTools);
  const r = hasEntries ? schemas.note.safeParse(json.value) : schemas.noNote.safeParse(json.value);
  return r.success ? { ok: true, value: r.data } : { ok: false, problems: problemsOf(r.error) };
}

/** Đọc nội dung một file đợt phát hành. Kiểm `id` = tên file nằm ở bộ đọc thư mục (`readWhatsNewBatchDir`). */
export function parseWhatsNewBatch(text: string, knownTools: readonly string[]): WhatsNewParseResult<WhatsNewBatch> {
  const json = parseJson(text);
  if (!json.ok) return INVALID_JSON;
  if (!isPlainObject(json.value)) return NOT_OBJECT;
  const r = batchSchema(knownTools).safeParse(json.value);
  if (!r.success) return { ok: false, problems: problemsOf(r.error) };
  const cross = batchProblems(r.data);
  return cross.length === 0 ? { ok: true, value: r.data } : { ok: false, problems: cross };
}
