/**
 * Khoá phía client (145): web sinh một khoá cho mỗi lần Enter bằng `crypto.getRandomValues` (16 byte, viết hex thường) và gửi lại đúng
 * khoá đó khi thử lại. Duy nhất theo người.
 */
export function isClientKey(value: string): boolean {
  return /^[0-9a-f]{32}$/.test(value);
}
