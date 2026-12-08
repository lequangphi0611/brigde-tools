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

export type GuardTarget = { readonly to: "/setup" } | { readonly to: "/login"; readonly redirect?: string } | { readonly to: "/"; readonly href?: string } | null;

/**
 * Đích chuyển hướng của guard phiên (D-13). `href` = đường hiện tại + search (giữ để quay lại sau đăng nhập). null = ở lại.
 * - `setup_required` → `/setup` (mọi đường trừ `/setup`)
 * - `anonymous` → `/login?redirect=…` (mọi đường trừ `/login`, `/setup`; `/setup` cũng về `/login`)
 * - `authenticated` mà vào `/login` hay `/setup` → `redirect` hợp lệ hoặc `/`
 */
export function sessionGuardTarget(pathname: string, href: string, loginRedirect: string | undefined, session: SessionDto | null): GuardTarget {
  if (session === null) return null;
  if (session.state === "setup_required") return pathname === "/setup" ? null : { to: "/setup" };
  if (session.state === "anonymous") {
    if (pathname === "/login") return null;
    return { to: "/login", redirect: href };
  }
  if (pathname === "/login" || pathname === "/setup") return { to: "/", href: safeRedirect(pathname === "/login" ? loginRedirect : undefined) };
  return null;
}
