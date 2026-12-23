/**
 * Khoá phía client của một lần ghi (32 ký tự hex thường). Không dùng `crypto.randomUUID`: hàm đó chỉ có ở origin an toàn, mà app được mở
 * qua http trong LAN.
 */
export function newClientKey(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
