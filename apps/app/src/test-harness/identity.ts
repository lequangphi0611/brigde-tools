import { randomBytes, scryptSync } from "node:crypto";
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import { issueSession } from "../contexts/identity-access/application/issue-session.ts";
import { ResetPassword } from "../contexts/identity-access/application/reset-password.ts";
import { FixedTemporaryPasswords } from "../contexts/identity-access/infrastructure/fixed-temporary-passwords.ts";
import { authLine } from "../server/identity/auth-line.ts";
import type { UnitOfWork } from "../shared/ports/unit-of-work.port.ts";
import type { DomainEventPublisher } from "../shared/ports/domain-event-publisher.port.ts";
import { viewerIdOf } from "../contexts/identity-access/domain/session.ts";
import type { SetUserAccess } from "../contexts/identity-access/application/set-user-access.ts";
import type { PasswordHasher } from "../contexts/identity-access/application/password-hasher.port.ts";
import type { SessionRepository } from "../contexts/identity-access/application/session-repository.port.ts";
import type { SessionTokens } from "../contexts/identity-access/application/session-tokens.port.ts";
import type { UserAccountRepository } from "../contexts/identity-access/application/user-account-repository.port.ts";
import { checkPasswordPolicy } from "../contexts/identity-access/domain/password-policy.ts";
import { parseUsername, usernameKeyOf } from "../contexts/identity-access/domain/username.ts";
import { CHEAP_SCRYPT_PARAMS } from "../contexts/identity-access/infrastructure/scrypt-password-hasher.ts";
import type { Database } from "../shared/infrastructure/sqlite/open-database.ts";
import type { Clock } from "../shared/ports/clock.port.ts";

/**
 * Harness Identity (029, D-14): admin mặc định + phiên cố định cho e2e, tạo/xoá tài khoản, tạo phiên, ghi đè địa chỉ client.
 * CHỈ lắp ở nhánh fake; token cố định không bao giờ có ở nhánh thật.
 */
export const DEFAULT_USERNAME = "fake-user"; // trùng FakeGitHub.checkAccess().login
export const DEFAULT_PASSWORD = "fake-password-123";
export const DEFAULT_SESSION_TOKEN = "fake-session-fake-user";
export const DEFAULT_SESSION_EXPIRES_AT = "9999-12-31T00:00:00.000Z";

/** Địa chỉ client giả (D-14): mọi request `/api/*` kế tiếp coi như đến từ địa chỉ này; `null` = địa chỉ socket thật. */
export class ClientAddressOverride {
  private current: string | null = null;
  set(address: string | null): void {
    this.current = address;
  }
  /** Địa chỉ đã ghi đè, hoặc `real(c)` khi không ghi đè. */
  resolve(c: Context, real: (c: Context) => string): string {
    return this.current ?? real(c);
  }
}

let cachedDefaultHash: string | null = null;
/** Chuỗi băm tự mô tả của mật khẩu mặc định (tham số rẻ), tính đồng bộ một lần: fake phải có admin ngay khi dựng, trước mọi request. */
function defaultPasswordHash(): string {
  if (cachedDefaultHash === null) {
    const salt = randomBytes(16);
    const { N, r, p } = CHEAP_SCRYPT_PARAMS;
    const key = scryptSync(DEFAULT_PASSWORD, salt, 64, { N, r, p });
    cachedDefaultHash = `scrypt$N=${N},r=${r},p=${p}$${salt.toString("base64")}$${key.toString("base64")}`;
  }
  return cachedDefaultHash;
}

export interface IdentityHarnessDeps {
  storage: Database;
  clock: Clock;
  accounts: UserAccountRepository;
  sessions: SessionRepository;
  tokens: SessionTokens;
  hasher: PasswordHasher;
  /** Use case thật mà 059/033 sẽ dùng (030): harness cấp quyền qua đúng quy tắc kiểm. */
  setUserAccess: SetUserAccess;
  throttle: { reset(): void };
  /** Giới hạn tạo tài khoản qua link mời (059): `/reset` xoá đếm. */
  signupThrottle: { reset(): void };
  unitOfWork: UnitOfWork;
  /** Phát `AccountCreated` (103) khi harness tạo tài khoản (`POST /accounts`); admin mặc định không phát (không có mốc đọc). */
  events: DomainEventPublisher;
  /** In dòng `[auth]` (đã dựng bằng `authLine`). */
  log: (line: string) => void;
  cookieName: string;
  address: ClientAddressOverride;
}

export interface IdentityHarness {
  /** Mount ở `/__test__/identity`. */
  routes: Hono;
  /** Bảo đảm admin mặc định và phiên cố định tồn tại (idempotent). Tạo thẳng, không phát `AccountCreated`: admin mặc định không có mốc đọc (103, D-3). */
  ensureDefault(): { cookieName: string; token: string };
  /** Phần của `/reset` chạy sau khi xoá bảng: xoá đếm sai, bỏ ghi đè địa chỉ, tạo lại admin mặc định. */
  reset(): void;
}

const accountSchema = z.object({ username: z.string(), password: z.string(), role: z.enum(["admin", "member"]).default("admin") }).strict();
const sessionSchema = z.object({ username: z.string() }).strict();
const accessSchema = z
  .object({ username: z.string(), tools: z.array(z.object({ tool: z.string(), projects: z.array(z.string()).optional() }).strict()) })
  .strict();
const resetPasswordSchema = z.object({ username: z.string(), temporaryPassword: z.string() }).strict();
const addressSchema = z.object({ address: z.string().min(1).nullable() }).strict();

export function identityHarness(deps: IdentityHarnessDeps): IdentityHarness {
  const { accounts, sessions, tokens, clock, cookieName } = deps;

  function ensureDefault(): { cookieName: string; token: string } {
    const key = usernameKeyOf(DEFAULT_USERNAME);
    const account =
      accounts.findByUsernameKey(key) ??
      accounts.add({ username: DEFAULT_USERNAME, usernameKey: key, role: "admin", passwordHash: defaultPasswordHash(), createdAt: clock.now().toISOString() });
    const tokenHash = tokens.hash(DEFAULT_SESSION_TOKEN);
    if (!sessions.findByTokenHash(tokenHash)) {
      sessions.add({ tokenHash, userId: account.id, createdAt: clock.now().toISOString(), expiresAt: DEFAULT_SESSION_EXPIRES_AT });
    }
    return { cookieName, token: DEFAULT_SESSION_TOKEN };
  }

  const temporaryPasswords = new FixedTemporaryPasswords([]);
  const resetPassword = new ResetPassword({ accounts, sessions, hasher: deps.hasher, temporaryPasswords, unitOfWork: deps.unitOfWork, clock });

  const r = new Hono();
  r.post("/default", (c) => c.json(ensureDefault()));
  r.post("/clear", (c) => {
    deps.storage.raw.exec("DELETE FROM github_login_check; DELETE FROM invite_signup; DELETE FROM invite_link; DELETE FROM user_project_grant; DELETE FROM user_tool_grant; DELETE FROM user_session; DELETE FROM user_account; DELETE FROM issue_read_mark; DELETE FROM issue_interest; DELETE FROM issue_inbox_pin; DELETE FROM viewer_read_start; DELETE FROM member_message_recipient; DELETE FROM member_message; DELETE FROM sqlite_sequence WHERE name = 'user_account'");
    return c.json({ ok: true });
  });
  r.post("/accounts", async (c) => {
    const body = accountSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    const username = parseUsername(body.data.username);
    if (!username.ok) return c.json({ error: username.error }, 400);
    const policy = checkPasswordPolicy(body.data.password, username.username);
    if (!policy.ok) return c.json({ error: policy.error }, 400);
    if (accounts.findByUsernameKey(username.usernameKey)) return c.json({ error: "username_taken" }, 409);
    const passwordHash = await deps.hasher.hash(policy.password);
    const role = body.data.role;
    const account = deps.unitOfWork.run(() => {
      const now = clock.now().toISOString();
      const added = accounts.add({ username: username.username, usernameKey: username.usernameKey, role, passwordHash, createdAt: now });
      deps.events.publish([{ type: "AccountCreated", userId: added.id, viewerId: viewerIdOf(added.id), role, occurredAt: now }]);
      return added;
    });
    return c.json({ id: account.id }, 201);
  });
  r.post("/sessions", async (c) => {
    const body = sessionSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    const account = accounts.findByUsernameKey(usernameKeyOf(body.data.username));
    if (!account) return c.json({ error: "not_found" }, 404);
    const token = issueSession({ sessions, tokens, clock }, account.id);
    return c.json({ cookieName, token });
  });
  r.put("/access", async (c) => {
    const body = accessSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    const account = accounts.findByUsernameKey(usernameKeyOf(body.data.username));
    if (!account) return c.json({ error: "not_found" }, 404);
    const result = deps.setUserAccess.set(account.id, body.data.tools.map((t) => (t.projects ? { tool: t.tool, projects: t.projects } : { tool: t.tool })));
    if (!result.ok) return c.json({ error: result.error }, 400);
    return c.json({ ok: true });
  });
  r.post("/reset-password", async (c) => {
    const body = resetPasswordSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    const username = parseUsername(body.data.username);
    if (!username.ok || !accounts.findByUsernameKey(username.usernameKey)) return c.json({ error: "user_not_found" }, 404);
    const policy = checkPasswordPolicy(body.data.temporaryPassword, username.username);
    if (!policy.ok) return c.json({ error: policy.error }, 400);
    temporaryPasswords.set(policy.password);
    const result = await resetPassword.reset(username.username);
    if (!result.ok) return c.json({ error: result.error }, 404);
    deps.log(authLine.passwordReset(result.userId, result.revoked));
    return c.json({ userId: result.userId, revoked: result.revoked });
  });
  r.post("/client-address", async (c) => {
    const body = addressSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    deps.address.set(body.data.address);
    return c.json({ ok: true });
  });

  return {
    routes: r,
    ensureDefault,
    reset() {
      deps.throttle.reset();
      deps.signupThrottle.reset();
      deps.address.set(null);
      ensureDefault();
    },
  };
}

/**
 * Bọc app Hono của test: request nào chưa có `cookie` thì mang cookie phiên đã cho (thường là admin mặc định,
 * `DEFAULT_SESSION_TOKEN`). Để test `app.request` cũ đi qua cổng phiên (029) mà không phải lặp header ở từng lời gọi.
 */
export function withSessionCookie(app: Hono, cookieName: string, token: string): Hono {
  const authed = Object.create(app) as Hono;
  authed.request = ((input: RequestInfo | URL, init?: RequestInit, env?: unknown, ctx?: unknown) => {
    if (typeof input !== "string" && !(input instanceof URL)) return (app.request as (...a: unknown[]) => unknown)(input, init, env, ctx);
    const headers = new Headers(init?.headers);
    if (!headers.has("cookie")) headers.set("cookie", `${cookieName}=${token}`);
    return (app.request as (...a: unknown[]) => unknown)(input, { ...init, headers }, env, ctx);
  }) as Hono["request"];
  return authed;
}
