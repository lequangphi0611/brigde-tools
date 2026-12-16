import type { Context } from "hono";
import { z } from "zod";
import { parseUsername } from "../../contexts/identity-access/domain/username.ts";
import { jsonBodyOf, type ApiRouter } from "../api-route.ts";
import { authLine } from "./auth-line.ts";
import { isLoopbackAddress } from "./client-address.ts";
import { accessDtoOf } from "./access-dto.ts";
import { currentUserOf } from "./current-user.ts";
import type { IdentityApiDeps } from "./identity-deps.ts";
import { sessionClearCookie, sessionSetCookie } from "./session-cookie.ts";
import { resolveRequestUser } from "./session-gate.ts";

const credentialsSchema = z.object({ username: z.string(), password: z.string() });
const changePasswordSchema = z.object({ currentPassword: z.string(), newPassword: z.string() });
/** 104 (D-5): `null` hoặc `""` = dùng username. Trường thừa → `invalid_input`. */
const githubLoginSchema = z.object({ login: z.string().max(200).nullable() }).strict();
/** Trần thân `PUT /api/account/github-login` (104). */
export const GITHUB_LOGIN_MAX_BODY_BYTES = 1024;

async function readBody<T>(c: Context, schema: z.ZodType<T>): Promise<T | null> {
  const raw: unknown = await c.req.json().catch(() => undefined);
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/**
 * Route nền tảng của Identity (029): `/api/session` (trạng thái, đăng nhập, đăng xuất), `/api/setup`
 * (thiết lập admin lần đầu), `/api/account/password`. Tool `app`; công khai trừ đăng xuất và đổi mật khẩu.
 */
export function registerIdentityApi(api: ApiRouter, identity: IdentityApiDeps): void {
  const addressOf = identity.clientAddress;
  /** Người dùng của request: do cổng phiên gắn; nếu chưa (cổng chưa bật) thì tự tra cookie. */
  const userOf = (c: Context) => currentUserOf(c) ?? resolveRequestUser(c, identity);
  const withCookie = (c: Context, token: string) => c.header("Set-Cookie", sessionSetCookie(identity.cookieName, token));

  api.route("GET", "/api/session", { tool: "app", access: "read", public: true }, (c) => {
    if (identity.authState.current() === "setup_required") return c.json({ state: "setup_required", setupAllowedHere: isLoopbackAddress(addressOf(c)) });
    const user = resolveRequestUser(c, identity);
    return c.json(user ? { state: "authenticated", user: { username: user.username, role: user.role, mustChangePassword: user.mustChangePassword }, access: accessDtoOf(identity.readAccess.of(user)) } : { state: "anonymous" });
  });

  api.route("POST", "/api/session", { tool: "app", access: "write", public: true }, async (c) => {
    const body = await readBody(c, credentialsSchema);
    if (!body) return c.json({ error: "invalid_input" }, 400);
    const from = addressOf(c);
    const result = await identity.logIn.logIn(body.username, body.password, from);
    if (result.ok) {
      identity.log(authLine.login(result.userId, result.user.mustChangePassword));
      withCookie(c, result.sessionToken);
      return c.json({ user: result.user, access: accessDtoOf(identity.readAccess.of({ userId: result.userId, role: result.user.role })) });
    }
    if (result.error === "setup_required") return c.json({ error: "setup_required" }, 409);
    identity.log(authLine.loginFail(result.error, from));
    if (result.error === "too_many_attempts") {
      c.header("Retry-After", String(result.retryAfterSec));
      return c.json({ error: "too_many_attempts", retryAfterSec: result.retryAfterSec }, 429);
    }
    if (result.error === "account_locked") return c.json({ error: "account_locked" }, 403);
    return c.json({ error: "invalid_credentials" }, 401);
  });

  api.route("DELETE", "/api/session", { tool: "app", access: "self" }, (c) => {
    const user = userOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    identity.logOut.logOut(user.sessionTokenHash);
    identity.log(authLine.logout(user.userId));
    c.header("Set-Cookie", sessionClearCookie(identity.cookieName));
    return c.body(null, 204);
  });

  api.route("GET", "/api/setup", { tool: "app", access: "read", public: true }, async (c) => {
    if (identity.authState.current() === "ready") return c.json({ error: "already_set_up" }, 409);
    if (!isLoopbackAddress(addressOf(c))) return c.json({ allowedHere: false, suggestedUsername: null });
    const login = await identity.serverLogin.currentLogin().catch(() => null);
    const parsed = login === null ? null : parseUsername(login);
    return c.json({ allowedHere: true, suggestedUsername: parsed?.ok ? parsed.username : null });
  });

  api.route("POST", "/api/setup", { tool: "app", access: "write", public: true }, async (c) => {
    if (!isLoopbackAddress(addressOf(c))) return c.json({ error: "setup_local_only" }, 403);
    if (identity.authState.current() === "ready") return c.json({ error: "already_set_up" }, 409);
    const body = await readBody(c, credentialsSchema);
    if (!body) return c.json({ error: "invalid_input" }, 400);
    const result = await identity.setUp.setUp(body.username, body.password);
    if (!result.ok) return c.json({ error: result.error }, result.error === "already_set_up" ? 409 : 400);
    identity.log(authLine.setup(result.userId));
    withCookie(c, result.sessionToken);
    return c.json({ user: { ...result.user, mustChangePassword: false }, access: accessDtoOf(identity.readAccess.of({ userId: result.userId, role: result.user.role })) }, 201);
  });

  // 104 (D-5): GitHub login của chính người gọi. Mọi người đã đăng nhập (tool `app`); web chỉ hiện mục khi có translator.
  api.route("GET", "/api/account/github-login", { tool: "app", access: "read" }, async (c) => {
    const user = userOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const view = await identity.getGitHubLogin.get(user.userId);
    return view === null ? c.json({ error: "unauthenticated" }, 401) : c.json(view);
  });

  api.route("PUT", "/api/account/github-login", { tool: "app", access: "self", maxBodyBytes: GITHUB_LOGIN_MAX_BODY_BYTES }, async (c) => {
    const user = userOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const body = githubLoginSchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const result = await identity.setGitHubLogin.set(user.userId, body.data.login);
    if (result.ok) return c.json(result.view);
    return result.error === "invalid_github_login" ? c.json({ error: "invalid_github_login" }, 400) : c.json({ error: "unauthenticated" }, 401);
  });

  api.route("PUT", "/api/account/password", { tool: "app", access: "self" }, async (c) => {
    const user = userOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const body = await readBody(c, changePasswordSchema);
    if (!body) return c.json({ error: "invalid_input" }, 400);
    const result = await identity.changePassword.change(user, body.currentPassword, body.newPassword, addressOf(c));
    if (result.ok) {
      identity.log(authLine.passwordChanged(user.userId, result.revoked, result.forced));
      withCookie(c, result.sessionToken);
      return c.json({ ok: true, user: { username: user.username, role: user.role, mustChangePassword: false } });
    }
    if (result.error === "wrong_current_password" || result.error === "too_many_attempts") identity.log(authLine.passwordFail(user.userId, result.error));
    if (result.error === "too_many_attempts") {
      c.header("Retry-After", String(result.retryAfterSec));
      return c.json({ error: "too_many_attempts", retryAfterSec: result.retryAfterSec }, 429);
    }
    return c.json({ error: result.error }, 400);
  });
}
