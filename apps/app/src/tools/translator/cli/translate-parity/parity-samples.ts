/**
 * Bộ mẫu của `translate-parity` (070, D-2): liệt kê thư mục mẫu và đọc từng file mẫu.
 * Phần chọn file, parse và dựng request là hàm thuần; `listSamples` chỉ đọc danh sách tên trong thư mục.
 * Không giữ message của lỗi parse (có thể trích nội dung); trường thừa của file mẫu (vd. `url`, `author`) bị bỏ.
 */

import { readdir } from "node:fs/promises";
import { hasTranslatableText, protect, type TranslationRequest } from "@app/core-translate";
import { countJapaneseChars, decodeInputBytes } from "../translate-issue/issue-input.ts";

/** Tối đa số file mẫu một lần chạy (Câu hỏi 7): chặn gõ nhầm thư mục làm tốn tiền của key. */
export const MAX_SAMPLES = 100;

export type SampleListError = "samples_not_found" | "no_samples" | "too_many_samples";

export type SampleList =
  | { readonly ok: true; readonly files: readonly string[]; readonly ignored: number }
  | { readonly ok: false; readonly error: SampleListError };

export interface SampleDirEntry {
  readonly name: string;
  /** File thường (thư mục, symlink… không phải mẫu và không tính vào `ignored`). */
  readonly isFile: boolean;
}

/** So sánh theo code point (không theo code unit UTF-16): thứ tự xác định trên mọi máy. */
export function compareCodePoints(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = x[i]!.codePointAt(0)! - y[i]!.codePointAt(0)!;
    if (d !== 0) return d;
  }
  return x.length - y.length;
}

const isSampleName = (name: string): boolean => /\.json$/i.test(name) && name.length > ".json".length;

/** Chọn mẫu từ danh sách mục của thư mục: file `*.json` (đuôi không phân biệt hoa thường, như Windows), sắp theo code point. */
export function selectSamples(entries: readonly SampleDirEntry[]): SampleList {
  const files = entries.filter((e) => e.isFile && isSampleName(e.name)).map((e) => e.name).sort(compareCodePoints);
  const ignored = entries.filter((e) => e.isFile && !isSampleName(e.name)).length;
  if (files.length === 0) return { ok: false, error: "no_samples" };
  if (files.length > MAX_SAMPLES) return { ok: false, error: "too_many_samples" };
  return { ok: true, files, ignored };
}

/** Liệt kê thư mục mẫu (không đệ quy). Không có, không phải thư mục hoặc không đọc được → `samples_not_found`. */
export async function listSamples(dir: string): Promise<SampleList> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return { ok: false, error: "samples_not_found" };
  }
  return selectSamples(entries.map((d) => ({ name: d.name, isFile: d.isFile() })));
}

export type SampleInputError = "input_unreadable" | "input_encoding" | "input_not_json" | "input_bad_shape";

export interface Sample {
  readonly title: string;
  readonly body: string;
  /** `comments[].body` theo thứ tự trong file. */
  readonly comments: readonly string[];
}

export type SampleParseResult = { readonly ok: true; readonly sample: Sample } | { readonly ok: false; readonly error: SampleInputError };

/**
 * JSON phải là object có `title: string`, `body: string`, tuỳ chọn `comments: [{ body: string, … }]` (output của
 * `gh issue view --json title,body,comments`). Mọi trường khác bỏ qua. `comments` có mà không đúng dạng → `input_bad_shape`.
 */
export function parseSampleJson(text: string): SampleParseResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: "input_not_json" };
  }
  const bad = { ok: false, error: "input_bad_shape" } as const;
  if (!isRecord(value)) return bad;
  const { title, body, comments } = value;
  if (typeof title !== "string" || typeof body !== "string") return bad;
  if (comments === undefined) return { ok: true, sample: { title, body, comments: [] } };
  if (!Array.isArray(comments)) return bad;
  const bodies: string[] = [];
  for (const c of comments) {
    if (!isRecord(c) || typeof c.body !== "string") return bad;
    bodies.push(c.body);
  }
  return { ok: true, sample: { title, body, comments: bodies } };
}

/** Byte của file mẫu → mẫu. Giải mã như `translate-issue` (UTF-8, UTF-8 BOM, UTF-16LE BOM). */
export function parseSampleBytes(bytes: Uint8Array): SampleParseResult {
  const decoded = decodeInputBytes(bytes);
  if ("error" in decoded) return { ok: false, error: decoded.error };
  return parseSampleJson(decoded.text);
}

/**
 * Request dịch của một mẫu: đoạn `title`, `body`, `comment-1`…`comment-N`; glossary rỗng, không `hint`
 * (như job dịch thật khi title nằm trong job). Cùng request cho cả hai phía.
 */
export function sampleRequest(sample: Sample): TranslationRequest {
  return {
    direction: { from: "ja", to: "vi" },
    segments: [
      { id: "title", text: sample.title },
      { id: "body", text: sample.body },
      ...sample.comments.map((text, i) => ({ id: `comment-${i + 1}`, text })),
    ],
    context: { glossary: [] },
  };
}

export interface SampleStats {
  /** Số đoạn có chữ cần dịch (sau khi che phần giữ nguyên). */
  readonly segments: number;
  /** Tổng độ dài (code unit) của các đoạn cần dịch. */
  readonly srcChars: number;
  /** Số ký tự kana/kanji của mọi đoạn. */
  readonly jaChars: number;
}

/** Số liệu của mẫu như dòng trạng thái của `translate-issue`. */
export function sampleStats(request: TranslationRequest): SampleStats {
  const translatable = request.segments.filter((s) => hasTranslatableText(protect(s.text).masked));
  return {
    segments: translatable.length,
    srcChars: translatable.reduce((n, s) => n + s.text.length, 0),
    jaChars: request.segments.reduce((n, s) => n + countJapaneseChars(s.text), 0),
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
