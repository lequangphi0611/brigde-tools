import type { Context } from "hono";
import { isLoopbackAddress } from "./client-address.ts";
import { setCurrentUser } from "./current-user.ts";
import type { IdentityApiDeps } from "./identity-deps.ts";
import { sessionTokenOf } from "./session-cookie.ts";

/**
 * Ngoại lệ probe vận hành (029, D-11): hai route GET này không cần phiên khi socket là loopback, để CLI `service`
 * của bản đã cài trước 029 dò được app mới (không thì deploy tự rollback). 061: chỉ miễn khi KHÔNG có phiên; có phiên hợp lệ thì
 * cổng phân quyền xét như route thường (member → 403 vì `adminOnly`). `/api/queue` không nằm trong danh sách. Bỏ khi mọi bản cài đã có CLI >= 029 (ADR-0030).
 */
export const OPERATIONAL_PROBE_PATHS: readonly string[] = ["/api/status/summary", "/api/status"];

/**
 * Route duy nhất mà phiên của tài khoản buộc đổi mật khẩu (060, D-4) được gọi ngoài route công khai: đăng xuất và đổi mật khẩu.
 * Dạng `"<METHOD> <path>"`.
 */
export const PASSWORD_CHANGE_ALLOWED: readonly string[] = ["DELETE /api/session", "PUT /api/account/password"];

/** Người dùng của phiên trong cookie, hoặc `null` (không cookie, token sai, hết hạn). */
export function resolveRequestUser(c: Context, identity: IdentityApiDeps) {
  const token = sessionTokenOf(c, identity.cookieName);
  return token === null ? null : identity.resolveSession.resolve(token);
}

/**
 * Cổng phiên cho `/api/*` (029, D-5), gắn vào `createApiRouter`: route công khai → qua; ngoại lệ probe; app
 * `setup_required` → 401; không phiên hợp lệ → 401; hợp lệ → gắn người dùng hiện tại vào context.
 */
export type SessionGuard = (c: Context, route: { readonly method: string; readonly public: boolean }) => Response | null;

export function createSessionGate(identity: IdentityApiDeps): SessionGuard {
  return (c, route) => {
    if (route.public) return null;
    if (route.method === "GET" && OPERATIONAL_PROBE_PATHS.includes(c.req.path) && isLoopbackAddress(identity.clientAddress(c))) {
      // Không phiên (hoặc phiên sai) vẫn qua. Có phiên hợp lệ thì gắn người dùng để cổng phân quyền (030) xét như route thường.
      const probeUser = resolveRequestUser(c, identity);
      if (probeUser) setCurrentUser(c, probeUser);
      return null;
    }
    if (identity.authState.current() === "setup_required") return c.json({ error: "setup_required" }, 401);
    const user = resolveRequestUser(c, identity);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    setCurrentUser(c, user);
    return null;
  };
}
