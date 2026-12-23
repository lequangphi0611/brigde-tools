/** Ký tự không được có trong tên một dòng: điều khiển (Cc, gồm xuống dòng và tab), ngắt dòng/đoạn Unicode, surrogate lẻ. */
const FORBIDDEN = /[\p{Cc}\p{Zl}\p{Zp}\p{Cs}]/u;

/**
 * Tên sticky / tên việc (145): NFC, bỏ khoảng trắng hai đầu, một dòng, không ký tự điều khiển, 1–`max` ký tự Unicode (code point).
 * Không hợp lệ → `null`. Thuần.
 */
export function normalizeName(raw: string, max: number): string | null {
  const name = raw.normalize("NFC").trim();
  if (name === "" || FORBIDDEN.test(name) || [...name].length > max) return null;
  return name;
}
