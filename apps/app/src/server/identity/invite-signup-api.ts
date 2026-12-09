import type { Context } from "hono";
import { z } from "zod";
import type { LoginThrottle } from "../../contexts/identity-access/application/login-throttle.ts";
import type { ReadUserAccess } from "../../contexts/identity-access/application/read-user-access.ts";
import type { GetInvitePreview, SignUpWithInvite } from "../../contexts/identity-access/application/sign-up-with-invite.ts";
import type { ApiRouter } from "../api-route.ts";
import { accessDtoOf } from "./access-dto.ts";
import { authLine } from "./auth-line.ts";
import { sessionSetCookie } from "./session-cookie.ts";

/** Phần của `Deps` mà route công khai tạo tài khoản qua link mời dùng (059, D-6). */
export interface InviteSignupApiDeps {
  readonly signUp: SignUpWithInvite;
  readonly preview: GetInvitePreview;
  /** Giới hạn tạo tài khoản: 10 lần gửi form / 15 phút / địa chỉ client (D-5). */
  readonly throttle: LoginThrottle;
  readonly readAccess: ReadUserAccess;
  readonly cookieName: string;
  readonly clientAddress: (c: Context) => string;
  /** In một dòng `[auth]`. */
  readonly log: (line: string) => void;
}

/** Token hợp lệ về dạng (32 byte base64url); sai dạng bị từ chối sớm bằng cùng mã `invite_unavailable`, không chạm DB. */
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

const signupSchema = z.object({ username: z.string(), password: z.string() }).strict();

/**
 * Route công khai của link mời (059, ADR-0034): xem trước và tạo tài khoản `member`. Một mã `404 invite_unavailable` cho mọi link
 * không dùng được (lý do chỉ vào log). Log không token, URL, username đã gõ, mật khẩu, id project.
 */
export function registerInviteSignupApi(api: ApiRouter, deps: InviteSignupApiDeps): void {
  const unavailable = (c: Context) => c.json({ error: "invite_unavailable" }, 404);

  api.route("GET", "/api/invites/:token", { tool: "app", access: "read", public: true }, (c) => {
    const token = c.req.param("token") ?? "";
    if (!TOKEN_FORMAT.test(token)) return unavailable(c);
    const result = deps.preview.preview(token);
    return result.ok ? c.json({ tools: result.tools }) : unavailable(c);
  });

  api.route("POST", "/api/invites/:token/signup", { tool: "app", access: "write", public: true }, async (c) => {
    const parsed = signupSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const from = deps.clientAddress(c);
    const decision = deps.throttle.reserve(from);
    if (decision.blocked) {
      deps.log(authLine.inviteSignupFail("too_many_attempts", null, from));
      c.header("Retry-After", String(decision.retryAfterSec));
      return c.json({ error: "too_many_attempts", retryAfterSec: decision.retryAfterSec }, 429);
    }
    const token = c.req.param("token") ?? "";
    if (!TOKEN_FORMAT.test(token)) {
      deps.log(authLine.inviteSignupFail("unknown", null, from));
      return unavailable(c);
    }
    const result = await deps.signUp.signUp(token, parsed.data.username, parsed.data.password);
    if (result.ok) {
      deps.log(
        authLine.inviteSignup(
          result.userId,
          result.inviteId,
          result.grants.map((g) => g.tool),
          result.grants.reduce((n, g) => n + (g.projects?.length ?? 0), 0),
          from,
        ),
      );
      c.header("Set-Cookie", sessionSetCookie(deps.cookieName, result.sessionToken));
      return c.json({ user: result.user, access: accessDtoOf(deps.readAccess.of({ userId: result.userId, role: result.user.role })) }, 201);
    }
    if (result.error === "invite_unavailable") {
      deps.log(authLine.inviteSignupFail(result.reason, result.inviteId, from));
      return unavailable(c);
    }
    if (result.error === "username_taken") {
      deps.log(authLine.inviteSignupFail("username_taken", result.inviteId, from));
      return c.json({ error: "username_taken" }, 409);
    }
    return c.json({ error: result.error }, 400);
  });
}
