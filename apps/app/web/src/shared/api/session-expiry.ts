/**
 * Phiên mất hiệu lực giữa chừng (029, D-13): mọi lời gọi `/api/*` nhận `401` có mã `unauthenticated` hoặc `setup_required`
 * → báo cho `app/` (đăng ký callback; `shared/` không import `app/`). Một chỗ duy nhất nên mọi `fetch` của feature đều được phủ.
 */
export type SessionLost = "unauthenticated" | "setup_required";

/** Mã lỗi 401 của cổng phiên; `null` nếu không phải mất phiên (vd. `invalid_credentials` của đăng nhập, mã lạ, JSON hỏng). */
export function sessionLostReason(status: number, body: unknown): SessionLost | null {
  if (status !== 401 || typeof body !== "object" || body === null) return null;
  const code = (body as { error?: unknown }).error;
  return code === "unauthenticated" || code === "setup_required" ? code : null;
}

/**
 * 403 `forbidden` của cổng phân quyền (030, quyền đã đổi giữa chừng) hoặc `password_change_required` (060, tài khoản vừa bị đặt lại
 * mật khẩu). Mã khác (vd. `forbidden_host`) không tính.
 */
export function accessLostReason(status: number, body: unknown): "forbidden" | "password_change_required" | null {
  if (status !== 403 || typeof body !== "object" || body === null) return null;
  const code = (body as { error?: unknown }).error;
  return code === "forbidden" || code === "password_change_required" ? code : null;
}

let handler: ((reason: SessionLost) => void) | null = null;
let accessHandler: (() => void) | null = null;
let installed = false;

export function onSessionLost(cb: (reason: SessionLost) => void): void {
  handler = cb;
}

/** `app/` đăng ký: gọi khi một lời gọi `/api/*` nhận 403 `forbidden` hay `password_change_required` (đọc lại phiên, chạy lại guard). */
export function onAccessLost(cb: () => void): void {
  accessHandler = cb;
}

/** Tín hiệu lượt mở (220). Khai ở đây vì `app/usage` gửi còn file này bỏ qua nó. */
export const USAGE_PATH = "/api/usage";
/** Báo trang hỏng (221), `app/client-errors` gửi; bỏ qua như trên. */
export const CLIENT_ERRORS_PATH = "/api/client-errors";
const SILENT_PATHS: readonly string[] = [USAGE_PATH, CLIENT_ERRORS_PATH];

/**
 * Chỉ request cùng origin tới `/api/*`, trừ `DELETE /api/session` (đăng xuất phiên đã chết không báo mất phiên lần hai) và
 * `SILENT_PATHS` (tín hiệu nền của 220, 221: hỏng thì im lặng, không đẩy người dùng ra đăng nhập).
 */
export function isWatchedRequest(input: RequestInfo | URL, init?: RequestInit): boolean {
  const base = globalThis.location?.origin ?? "http://localhost";
  let url: URL;
  try {
    url = new URL(input instanceof Request ? input.url : String(input), base);
  } catch {
    return false;
  }
  if (url.origin !== base || !url.pathname.startsWith("/api/") || SILENT_PATHS.includes(url.pathname)) return false;
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  return !(method === "DELETE" && url.pathname === "/api/session");
}

/** Bọc `fetch` toàn cục một lần: đọc bản sao của phản hồi 401 để nhận ra mất phiên, không đụng tới phản hồi trả về. */
export function installSessionExpiryInterceptor(): void {
  if (installed) return;
  installed = true;
  const original = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (...args: Parameters<typeof fetch>): Promise<Response> => {
    const res = await original(...args);
    if (res.status === 401 && isWatchedRequest(args[0], args[1])) {
      const body: unknown = await res.clone().json().catch(() => null);
      const reason = sessionLostReason(res.status, body);
      if (reason !== null) handler?.(reason);
    }
    if (res.status === 403 && isWatchedRequest(args[0], args[1])) {
      const body: unknown = await res.clone().json().catch(() => null);
      if (accessLostReason(res.status, body) !== null) accessHandler?.();
    }
    return res;
  };
}
