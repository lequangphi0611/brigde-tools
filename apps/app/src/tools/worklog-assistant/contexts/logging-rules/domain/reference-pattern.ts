import { charLength, hasControlChar, normalizeRuleText } from "./rule-text.ts";

/**
 * Mẫu tham chiếu (`ReferencePattern`, 093 D-3): ký tự cố định xen chỗ trống `{số}` (dãy chữ số) và `{tên}` (đoạn tên `A-Za-z0-9._-`).
 * Không phải regex: `.`, `?`, `*`, `(`… là ký tự thường. Giá trị luôn ở dạng chuẩn (bí danh `{so}`, `{ten}` đã đổi thành `{số}`, `{tên}`).
 * Ngữ nghĩa khớp với description chốt ở spec 093 D-3; code khớp ở 096.
 */
export type ReferencePattern = string & { readonly __brand: "ReferencePattern" };

/** Chỗ trống dạng chuẩn (viết bằng escape để chắc là NFC). */
export const NUMBER_PLACEHOLDER = "{số}";
export const NAME_PLACEHOLDER = "{tên}";

/** Độ dài tối đa của một mẫu (093 D-3). */
export const MAX_REFERENCE_PATTERN_LENGTH = 300;

/** Mã lỗi của một mẫu, theo thứ tự kiểm (093 D-3; `invalid_text` là luật chung mọi chuỗi của D-2, kiểm trước). */
export type ReferencePatternError =
  | "invalid_text"
  | "required"
  | "too_long"
  | "pattern_whitespace"
  | "pattern_unknown_placeholder"
  | "pattern_no_placeholder"
  | "pattern_adjacent_placeholders"
  | "pattern_no_literal";

export type ReferencePatternParse = { readonly ok: true; readonly pattern: ReferencePattern } | { readonly ok: false; readonly error: ReferencePatternError };

type PlaceholderKind = "number" | "name";

/** Tên trong `{…}` được nhận (sau NFC) → loại chỗ trống. */
const PLACEHOLDER_NAMES: ReadonlyMap<string, PlaceholderKind> = new Map([
  ["số", "number"],
  ["so", "number"],
  ["tên", "name"],
  ["ten", "name"],
]);

const CANONICAL: Readonly<Record<PlaceholderKind, string>> = { number: NUMBER_PLACEHOLDER, name: NAME_PLACEHOLDER };

type Part = { readonly literal: string } | { readonly placeholder: PlaceholderKind };

/**
 * Kiểm và chuẩn hoá một mẫu (093 D-3). Trả mã lỗi đầu tiên theo thứ tự: `invalid_text` → `required` / `too_long` → `pattern_whitespace`
 * → `pattern_unknown_placeholder` (`{…}` lạ, `{` hoặc `}` lẻ) → `pattern_no_placeholder` → `pattern_adjacent_placeholders` →
 * `pattern_no_literal`. Thuần.
 */
export function parseReferencePattern(raw: string): ReferencePatternParse {
  const text = normalizeRuleText(raw);
  if (hasControlChar(text)) return { ok: false, error: "invalid_text" };
  if (text === "") return { ok: false, error: "required" };
  if (charLength(text) > MAX_REFERENCE_PATTERN_LENGTH) return { ok: false, error: "too_long" };
  if (/\s/u.test(text)) return { ok: false, error: "pattern_whitespace" };

  const parts: Part[] = [];
  let literal = "";
  let i = 0;
  while (i < text.length) {
    const ch = text.charAt(i);
    if (ch === "}") return { ok: false, error: "pattern_unknown_placeholder" };
    if (ch === "{") {
      const end = text.indexOf("}", i + 1);
      const kind = end < 0 ? undefined : PLACEHOLDER_NAMES.get(text.slice(i + 1, end));
      if (kind === undefined) return { ok: false, error: "pattern_unknown_placeholder" };
      if (literal !== "") parts.push({ literal });
      literal = "";
      parts.push({ placeholder: kind });
      i = end + 1;
      continue;
    }
    literal += ch;
    i += 1;
  }
  if (literal !== "") parts.push({ literal });

  if (!parts.some((p) => "placeholder" in p)) return { ok: false, error: "pattern_no_placeholder" };
  if (parts.some((p, k) => "placeholder" in p && k > 0 && "placeholder" in (parts[k - 1] as Part))) return { ok: false, error: "pattern_adjacent_placeholders" };
  if (!parts.some((p) => "literal" in p)) return { ok: false, error: "pattern_no_literal" };

  const canonical = parts.map((p) => ("literal" in p ? p.literal : CANONICAL[p.placeholder])).join("");
  return { ok: true, pattern: canonical as ReferencePattern };
}
