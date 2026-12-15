/**
 * Khớp mẫu tham chiếu với description (096 D-2), đúng ngữ nghĩa chốt ở 093 D-3. Thuần, không I/O.
 *
 * Mẫu ở dạng chuẩn của Logging Rules (`{số}`, `{tên}` xen ký tự cố định; Worklog nhận chuỗi, không import Logging Rules). Không dựng regex
 * từ chuỗi người dùng (tránh ReDoS): thử tuần tự từng vị trí bắt đầu, mỗi chỗ trống ăn tham lam trọn lớp của nó, không quay lui. Chi phí
 * tối đa O(độ dài text × độ dài mẫu).
 */

/** Chỗ trống dạng chuẩn (như `NUMBER_PLACEHOLDER`, `NAME_PLACEHOLDER` của Logging Rules). */
const NUMBER = "{số}";
const NAME = "{tên}";
/** Độ dài tối đa đoạn ăn của mỗi chỗ trống (093 D-3). */
export const REFERENCE_NUMBER_MAX = 18;
export const REFERENCE_NAME_MAX = 100;

type PlaceholderKind = "number" | "name";
type Part = { readonly literal: readonly string[] } | { readonly placeholder: PlaceholderKind };

const isDigit = (ch: string): boolean => ch >= "0" && ch <= "9";
const isNameChar = (ch: string): boolean => /^[A-Za-z0-9._-]$/.test(ch);
const inClass = (kind: PlaceholderKind, ch: string): boolean => (kind === "number" ? isDigit(ch) : isNameChar(ch));
const maxOf = (kind: PlaceholderKind): number => (kind === "number" ? REFERENCE_NUMBER_MAX : REFERENCE_NAME_MAX);
const isLetterOrNumber = (ch: string): boolean => /^[\p{L}\p{N}]$/u.test(ch);
/** So một ký tự không phân biệt hoa thường (theo từng code point, không đổi độ dài chuỗi). */
const sameFold = (a: string, b: string): boolean => a === b || a.toLowerCase() === b.toLowerCase() || a.toUpperCase() === b.toUpperCase();

/** Tách mẫu dạng chuẩn thành phần cố định (theo code point) và chỗ trống; mẫu sai dạng (`{`/`}` lạ, không chỗ trống hay không ký tự cố định) → `null`. */
function partsOf(pattern: string): Part[] | null {
  const text = pattern.normalize("NFC");
  const parts: Part[] = [];
  let literal: string[] = [];
  let i = 0;
  while (i < text.length) {
    if (text.startsWith(NUMBER, i) || text.startsWith(NAME, i)) {
      const kind: PlaceholderKind = text.startsWith(NUMBER, i) ? "number" : "name";
      if (literal.length > 0) parts.push({ literal });
      else if (parts.length > 0) return null; // hai chỗ trống liền nhau
      literal = [];
      parts.push({ placeholder: kind });
      i += kind === "number" ? NUMBER.length : NAME.length;
      continue;
    }
    const cp = String.fromCodePoint(text.codePointAt(i) ?? 0);
    if (cp === "{" || cp === "}") return null;
    literal.push(cp);
    i += cp.length;
  }
  if (literal.length > 0) parts.push({ literal });
  if (!parts.some((p) => "placeholder" in p) || !parts.some((p) => "literal" in p)) return null;
  return parts;
}

/** Thử khớp `parts` bắt đầu đúng tại `start` của `chars`; khớp → `true`. Mỗi chỗ trống ăn trọn dãy thuộc lớp (1…max), không quay lui. */
function matchesAt(parts: readonly Part[], chars: readonly string[], start: number): boolean {
  let pos = start;
  for (const part of parts) {
    if ("literal" in part) {
      if (pos + part.literal.length > chars.length) return false;
      for (let k = 0; k < part.literal.length; k++) if (!sameFold(chars[pos + k] ?? "", part.literal[k] ?? "")) return false;
      pos += part.literal.length;
      continue;
    }
    let end = pos;
    while (end < chars.length && inClass(part.placeholder, chars[end] ?? "")) end++;
    const eaten = end - pos;
    if (eaten < 1 || eaten > maxOf(part.placeholder)) return false;
    pos = end;
  }
  return true;
}

/**
 * Description có một đoạn con khớp mẫu (093 D-3): ký tự cố định so không phân biệt hoa thường (sau NFC); `{số}` ăn trọn dãy `0-9` dài
 * 1–18, `{tên}` ăn trọn dãy `A-Za-z0-9._-` dài 1–100 (dãy dài hơn → không khớp tại vị trí đó); mẫu bắt đầu bằng chữ/số thì ký tự ngay
 * trước đoạn khớp không được là chữ/số; mẫu bắt đầu bằng chỗ trống thì ký tự ngay trước không được thuộc lớp của nó ("ăn trọn"). `.`,
 * `?`, `*`, `(` là ký tự thường. Mẫu sai dạng → `false`. Thuần.
 */
export function referenceMatches(pattern: string, text: string): boolean {
  const parts = partsOf(pattern);
  if (parts === null) return false;
  const chars = [...text.normalize("NFC")];
  const first = parts[0];
  if (first === undefined) return false;
  for (let start = 0; start < chars.length; start++) {
    const before = start > 0 ? (chars[start - 1] ?? "") : "";
    if (before !== "") {
      if ("literal" in first) {
        if (isLetterOrNumber(first.literal[0] ?? "") && isLetterOrNumber(before)) continue;
      } else if (inClass(first.placeholder, before)) continue;
    }
    if (matchesAt(parts, chars, start)) return true;
  }
  return false;
}
