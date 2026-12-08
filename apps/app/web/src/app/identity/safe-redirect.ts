/**
 * Đích sau đăng nhập từ search param `redirect`. Chỉ nhận đường tương đối cùng gốc: bắt đầu bằng `/`, không phải `//` hay `/\`
 * (URL cùng giao thức tới host khác), không phải `/login` hay `/setup` (tránh vòng lặp). Sai → `/`.
 */
export function safeRedirect(value: string | null | undefined): string {
  if (typeof value !== "string" || !value.startsWith("/")) return "/";
  if (value.startsWith("//") || value.startsWith("/\\")) return "/";
  const path = value.split(/[?#]/, 1)[0] ?? "";
  if (path === "/login" || path === "/setup") return "/";
  return value;
}
