/** Chuỗi của bộ rule (093 D-2): mọi chuỗi trim + chuẩn hoá Unicode NFC trước khi kiểm hay so. Thuần. */
export function normalizeRuleText(raw: string): string {
  return raw.normalize("NFC").trim();
}

/** Ký tự điều khiển U+0000–U+001F, U+007F (mã `invalid_text`, 093 D-2). */
const CONTROL_CHAR = /[\u0000-\u001F\u007F]/;

/** Chuỗi (đã chuẩn hoá) có ký tự điều khiển. */
export function hasControlChar(text: string): boolean {
  return CONTROL_CHAR.test(text);
}

/** Độ dài theo code point (giới hạn "N ký tự" của 093 D-2, D-3), không theo đơn vị UTF-16. */
export function charLength(text: string): number {
  return [...text].length;
}

/** Khoá so trùng không phân biệt hoa thường (tên dự án, loại việc): NFC + `toLowerCase()` (093 D-2). */
export function caseInsensitiveKey(normalized: string): string {
  return normalized.toLowerCase();
}
