import type { Context } from "hono";
import { z } from "zod";
import type { ChangeRole } from "../../contexts/identity-access/application/change-role.ts";
import type { ChangeUsername } from "../../contexts/identity-access/application/change-username.ts";
import type { GrantToolToMembers } from "../../contexts/identity-access/application/grant-tool-to-members.ts";
import type { ListMembers, MemberView } from "../../contexts/identity-access/application/list-members.ts";
import type { LockAccount, UnlockAccount } from "../../contexts/identity-access/application/lock-account.ts";
import type { ResetMemberPassword } from "../../contexts/identity-access/application/reset-member-password.ts";
import type { SetMemberAccess } from "../../contexts/identity-access/application/set-member-access.ts";
import type { ApiRouter } from "../api-route.ts";
import { authLine } from "./auth-line.ts";
import { currentUserOf } from "./current-user.ts";

/** Phần của `Deps` mà route màn Thành viên dùng (033, D-4). */
export interface MemberApiDeps {
  readonly listMembers: ListMembers;
  readonly setMemberAccess: SetMemberAccess;
  readonly lockAccount: LockAccount;
  readonly unlockAccount: UnlockAccount;
  readonly resetMemberPassword: ResetMemberPassword;
  readonly changeUsername: ChangeUsername;
  readonly changeRole: ChangeRole;
  /** (131) Cấp thêm quyền cho nhiều member. */
  readonly grantToolToMembers: GrantToolToMembers;
  /** In một dòng `[auth]`. */
  readonly log: (line: string) => void;
}

const emptySchema = z.object({}).strict();
const accessSchema = z.object({ tools: z.array(z.object({ tool: z.string(), projects: z.array(z.string()).optional() }).strict()) }).strict();
const roleSchema = z.object({ role: z.enum(["admin", "member"]) }).strict();
const usernameSchema = z.object({ username: z.string() }).strict();
/** (131, D-4) Cấp thêm: một tool, board (tool theo board), 1–200 id nguyên dương. */
const bulkGrantSchema = z
  .object({
    tool: z.string(),
    projects: z.array(z.string()).optional(),
    userIds: z.array(z.number().int().positive().max(Number.MAX_SAFE_INTEGER)).min(1).max(200),
  })
  .strict();

/** `MemberDto` = hàng của `ListMembers`: không hash, không token; thời gian ISO UTC. */
const memberDto = (m: MemberView) => ({
  id: m.id,
  username: m.username,
  role: m.role,
  status: m.status,
  lockedAt: m.lockedAt,
  mustChangePassword: m.mustChangePassword,
  createdAt: m.createdAt,
  lastLoginAt: m.lastLoginAt,
  activeSessions: m.activeSessions,
  isSelf: m.isSelf,
  source: m.source,
  access: m.access,
});

async function readBody<T>(c: Context, schema: z.ZodType<T>): Promise<T | null> {
  const parsed = schema.safeParse(await c.req.json().catch(() => undefined));
  return parsed.success ? parsed.data : null;
}

/**
 * Route khu Quản trị: màn Thành viên (033). Tool hệ thống `admin` (member nhận 403 ở cổng). Mọi route theo `userId`,
 * không theo username. Mật khẩu tạm chỉ có trong response đặt lại (no-store), không vào log.
 */
export function registerMemberApi(api: ApiRouter, deps: MemberApiDeps): void {
  const memberOf = (actor: number, id: number) => deps.listMembers.list(actor).find((m) => m.id === id);
  const respond = (c: Context, actor: number, id: number, extra: Record<string, unknown> = {}) => {
    const member = memberOf(actor, id);
    return member ? c.json({ member: memberDto(member), ...extra }) : c.json({ error: "member_not_found" }, 404);
  };
  const failure = (c: Context, error: string) => {
    if (error === "member_not_found") return c.json({ error }, 404);
    // Người thao tác không còn là admin (062): cùng mã với cổng phân quyền để web đọc lại phiên (030).
    if (error === "actor_not_admin") return c.json({ error: "forbidden" }, 403);
    if (error === "cannot_target_self" || error === "target_is_admin" || error === "username_taken" || error === "last_admin") return c.json({ error }, 409);
    return c.json({ error }, 400);
  };
  /** `:id` hợp lệ = số nguyên dương; khác → null (404 member_not_found). */
  const idOf = (c: Context): number | null => {
    const raw = c.req.param("id") ?? "";
    return /^[1-9]\d{0,14}$/.test(raw) ? Number(raw) : null;
  };

  api.route("GET", "/api/admin/members", { tool: "admin", access: "read" }, (c) => {
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    return c.json({ members: deps.listMembers.list(user.userId).map(memberDto) });
  });

  api.route("POST", "/api/admin/members/grants", { tool: "admin", access: "write" }, async (c) => {
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const body = await readBody(c, bulkGrantSchema);
    if (!body) return c.json({ error: "invalid_input" }, 400);
    const result = deps.grantToolToMembers.grant(user.userId, body.projects ? { tool: body.tool, projects: body.projects } : { tool: body.tool }, body.userIds);
    if (!result.ok) return failure(c, result.error);
    for (const r of result.results) {
      if (r.outcome === "granted") deps.log(authLine.memberAccessAdded(r.userId, user.userId, result.grant.tool, r.projectsAdded));
    }
    return c.json({ results: result.results.map((r) => ({ userId: r.userId, outcome: r.outcome })) });
  });

  api.route("PUT", "/api/admin/members/:id/access", { tool: "admin", access: "write" }, async (c) => {
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const id = idOf(c);
    if (id === null) return c.json({ error: "member_not_found" }, 404);
    const body = await readBody(c, accessSchema);
    if (!body) return c.json({ error: "invalid_input" }, 400);
    const result = deps.setMemberAccess.set(user.userId, id, body.tools.map((t) => (t.projects ? { tool: t.tool, projects: t.projects } : { tool: t.tool })));
    if (!result.ok) return failure(c, result.error);
    deps.log(authLine.memberAccessSet(id, user.userId, result.grants.map((g) => g.tool), result.grants.reduce((n, g) => n + (g.projects?.length ?? 0), 0)));
    return respond(c, user.userId, id);
  });

  api.route("POST", "/api/admin/members/:id/lock", { tool: "admin", access: "write" }, async (c) => {
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const id = idOf(c);
    if (id === null) return c.json({ error: "member_not_found" }, 404);
    if (!(await readBody(c, emptySchema))) return c.json({ error: "invalid_input" }, 400);
    const result = deps.lockAccount.lock(user.userId, id);
    if (!result.ok) return failure(c, result.error);
    if (result.changed) deps.log(authLine.accountLocked(id, user.userId, result.revoked));
    return respond(c, user.userId, id);
  });

  api.route("POST", "/api/admin/members/:id/unlock", { tool: "admin", access: "write" }, async (c) => {
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const id = idOf(c);
    if (id === null) return c.json({ error: "member_not_found" }, 404);
    if (!(await readBody(c, emptySchema))) return c.json({ error: "invalid_input" }, 400);
    const result = deps.unlockAccount.unlock(user.userId, id);
    if (!result.ok) return failure(c, result.error);
    if (result.changed) deps.log(authLine.accountUnlocked(id, user.userId));
    return respond(c, user.userId, id);
  });

  api.route("POST", "/api/admin/members/:id/reset-password", { tool: "admin", access: "write" }, async (c) => {
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const id = idOf(c);
    if (id === null) return c.json({ error: "member_not_found" }, 404);
    if (!(await readBody(c, emptySchema))) return c.json({ error: "invalid_input" }, 400);
    const result = await deps.resetMemberPassword.reset(user.userId, id);
    if (!result.ok) return failure(c, result.error);
    deps.log(authLine.passwordResetBy(id, user.userId, result.revoked));
    c.header("Cache-Control", "no-store");
    return respond(c, user.userId, id, { temporaryPassword: result.temporaryPassword });
  });

  api.route("PUT", "/api/admin/members/:id/username", { tool: "admin", access: "write" }, async (c) => {
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const id = idOf(c);
    if (id === null) return c.json({ error: "member_not_found" }, 404);
    const body = await readBody(c, usernameSchema);
    if (!body) return c.json({ error: "invalid_input" }, 400);
    const result = deps.changeUsername.change(user.userId, id, body.username);
    if (!result.ok) return failure(c, result.error);
    if (result.changed) deps.log(authLine.usernameChanged(id, user.userId));
    return respond(c, user.userId, id);
  });

  api.route("PUT", "/api/admin/members/:id/role", { tool: "admin", access: "write" }, async (c) => {
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const id = idOf(c);
    if (id === null) return c.json({ error: "member_not_found" }, 404);
    const body = await readBody(c, roleSchema);
    if (!body) return c.json({ error: "invalid_input" }, 400);
    const result = deps.changeRole.change(user.userId, id, body.role);
    if (!result.ok) return failure(c, result.error);
    if (result.changed) deps.log(authLine.roleChanged(id, user.userId, result.from, result.to));
    return respond(c, user.userId, id);
  });
}
