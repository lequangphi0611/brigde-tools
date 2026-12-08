import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { SESSION_TTL_MS } from "../../contexts/identity-access/domain/session.ts";

/** Tên cookie phiên có cổng (029, D-4): cookie theo host, không theo cổng, nên bản cài và `pnpm dev` không đè nhau. */
export function sessionCookieName(port: number): string {
  return `bt_session_${port}`;
}

const MAX_AGE_SEC = SESSION_TTL_MS / 1000;
const ATTRIBUTES = "HttpOnly; SameSite=Lax; Path=/";

/** `Set-Cookie` cấp phiên. Không `Secure`: app chỉ chạy HTTP (rủi ro đã chấp nhận, ADR-0030). */
export function sessionSetCookie(name: string, token: string): string {
  return `${name}=${token}; ${ATTRIBUTES}; Max-Age=${MAX_AGE_SEC}`;
}

/** `Set-Cookie` xoá phiên (đăng xuất). */
export function sessionClearCookie(name: string): string {
  return `${name}=; ${ATTRIBUTES}; Max-Age=0`;
}

/** Token trong cookie của request (đúng tên cookie; tên khác, `Authorization`... không thay được). */
export function sessionTokenOf(c: Context, name: string): string | null {
  const value = getCookie(c, name);
  return value === undefined || value === "" ? null : value;
}
