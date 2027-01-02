/** Mã lỗi an toàn để in (không thông điệp, không đường dẫn). */
export function errorCode(e: unknown): string {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^\w{1,40}$/.test(code) ? code : "unknown";
}
