/**
 * Đích sau đăng nhập từ search param `redirect`. Chỉ nhận đường tương đối cùng gốc: bắt đầu bằng `/`, không phải `//` hay `/\`
 * (URL cùng giao thức tới host khác), không phải `/login`, `/setup` hay `/change-password` (tránh vòng lặp), không phải `/change-password` (060). Sai → `/`.
 */
export function safeRedirect(value: string | null | undefined): string {
  if (typeof value !== "string" || !value.startsWith("/")) return "/";
  if (value.startsWith("//") || value.startsWith("/\\")) return "/";
  // Ký tự điều khiển/khoảng trắng bị trình duyệt gỡ khi phân tích URL ("/\t/evil" thành "//evil").
  if (/[\x00-\x20\x7f]/.test(value)) return "/";
  const path = value.split(/[?#]/, 1)[0] ?? "";
  if (path === "/login" || path === "/setup" || path === "/change-password") return "/";
  return value;
}
