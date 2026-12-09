import type { QueryClient } from "@tanstack/react-query";
import { fetchSession, sessionQueryKey, type SessionDto } from "./api.ts";
import { safeRedirect } from "./safe-redirect.ts";

/** Đọc trạng thái phiên: đã đăng nhập thì dùng cache (không gọi lại mỗi lần chuyển trang), còn lại luôn hỏi lại. Lỗi mạng → null (cho qua, API vẫn chặn). */
export async function readSession(client: QueryClient): Promise<SessionDto | null> {
  const cached = client.getQueryData<SessionDto>(sessionQueryKey);
  if (cached?.state === "authenticated") return cached;
  const r = await fetchSession();
  if (!r.ok) return null;
  client.setQueryData(sessionQueryKey, r.data);
  return r.data;
}

/** `/invite/<token>` (059): miễn guard phiên, không sidebar, không tính "mất phiên". */
export const isInvitePath = (pathname: string): boolean => pathname.startsWith("/invite/");

export type GuardTarget = { readonly to: "/setup" } | { readonly to: "/change-password"; readonly redirect: string } | { readonly to: "/login"; readonly redirect?: string } | { readonly to: "/"; readonly href?: string } | null;

/**
 * Đích chuyển hướng của guard phiên (D-13). `href` = đường hiện tại + search (giữ để quay lại sau đăng nhập). null = ở lại.
 * - `setup_required` → `/setup` (mọi đường trừ `/setup`)
 * - `/invite/*` (059): luôn ở lại (trừ `setup_required` → `/setup`)
 * - `anonymous` → `/login?redirect=…` (mọi đường trừ `/login`, `/setup`; `/setup` cũng về `/login`)
 * - `authenticated` mà vào `/login` hay `/setup` → `redirect` hợp lệ hoặc `/`
 * - `authenticated` + `mustChangePassword` (060): mọi đường trừ `/change-password` → `/change-password?redirect=<href>`
 *   (vào `/login`/`/setup` thì giữ `redirect` của `/login`); không có cờ mà vào `/change-password` → `/`
 */
export function sessionGuardTarget(pathname: string, href: string, loginRedirect: string | undefined, session: SessionDto | null): GuardTarget {
  if (session === null) return null;
  if (session.state === "setup_required") return pathname === "/setup" ? null : { to: "/setup" };
  // 059: trang link mời công khai, mở được khi chưa đăng nhập; người đã đăng nhập tự thấy trạng thái "đang đăng nhập" của trang.
  if (isInvitePath(pathname)) return null;
  if (session.state === "anonymous") {
    if (pathname === "/login") return null;
    return { to: "/login", redirect: href };
  }
  // Đọc lỏng: phản hồi lạ (thiếu `user`) coi như không có cờ, không ném trong guard.
  if ((session as { user?: { mustChangePassword?: boolean } }).user?.mustChangePassword === true) {
    if (pathname === "/change-password") return null;
    return { to: "/change-password", redirect: pathname === "/login" || pathname === "/setup" ? safeRedirect(pathname === "/login" ? loginRedirect : undefined) : href };
  }
  if (pathname === "/change-password") return { to: "/", href: "/" };
  if (pathname === "/login" || pathname === "/setup") return { to: "/", href: safeRedirect(pathname === "/login" ? loginRedirect : undefined) };
  return null;
}
