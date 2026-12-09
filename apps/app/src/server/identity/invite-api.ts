import type { Context } from "hono";
import { z } from "zod";
import type { CreateInvite, InviteView, ListGrantableTools, ListInvites, StopInvite } from "../../contexts/identity-access/application/invites.ts";
import type { ApiRouter } from "../api-route.ts";
import { authLine } from "./auth-line.ts";
import { currentUserOf } from "./current-user.ts";

/** Phần của `Deps` mà route link mời dùng (058, D-5). */
export interface InviteApiDeps {
  readonly createInvite: CreateInvite;
  readonly stopInvite: StopInvite;
  readonly listInvites: ListInvites;
  readonly listGrantableTools: ListGrantableTools;
  /** Địa chỉ gốc của link mời (D-2); gọi mỗi lần dựng URL, không lưu. 032 chỉ thay nguồn ở composition root. */
  readonly inviteBaseUrl: () => string;
  /** Chế độ mạng hiện tại (032, D-8): `GET /api/admin/invites` trả kèm để web quyết định hiện dòng nhắc LAN. */
  readonly networkMode: () => "loopback" | "lan";
  /** In một dòng `[auth]`. */
  readonly log: (line: string) => void;
}

const createSchema = z
  .object({
    tools: z.array(z.object({ tool: z.string(), projects: z.array(z.string()).optional() }).strict()),
    expiresInDays: z.number().int().min(1).max(90).nullable(),
  })
  .strict();

function inviteDto(view: InviteView, baseUrl: string) {
  const { invite, status } = view;
  return {
    id: invite.id,
    status,
    joinedCount: view.joinedCount,
    url: status === "active" ? `${baseUrl}/invite/${invite.token}` : null,
    tools: view.tools.map((t) => ({ tool: t.tool, projects: t.projects.map((p) => ({ id: p.id, title: p.title, ref: p.ref, tracked: p.tracked })) })),
    createdAt: invite.createdAt,
    createdBy: view.createdByName,
    expiresAt: invite.expiresAt,
    stoppedAt: invite.stoppedAt,
  };
}

/**
 * Route khu Quản trị: link mời (058). Tool hệ thống `admin`: `decideRouteAccess` từ chối member ở mọi mức (030 D-2).
 * Token và URL không bao giờ vào log; không có route sửa/xoá (link bất biến, chỉ dừng mời).
 */
export function registerInviteApi(api: ApiRouter, deps: InviteApiDeps): void {
  const dto = (view: InviteView) => inviteDto(view, deps.inviteBaseUrl());

  api.route("GET", "/api/admin/grantable-tools", { tool: "admin", access: "read" }, (c) => c.json({ tools: deps.listGrantableTools.list() }));

  api.route("GET", "/api/admin/invites", { tool: "admin", access: "read" }, (c) => c.json({ invites: deps.listInvites.list().map(dto), network: deps.networkMode() }));

  api.route("POST", "/api/admin/invites", { tool: "admin", access: "write" }, async (c: Context) => {
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const parsed = createSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const result = deps.createInvite.create(user.userId, {
      tools: parsed.data.tools.map((t) => (t.projects ? { tool: t.tool, projects: t.projects } : { tool: t.tool })),
      expiresInDays: parsed.data.expiresInDays,
    });
    if (!result.ok) return c.json({ error: result.error === "invalid_expiry" ? "invalid_input" : result.error }, 400);
    const { invite } = result;
    deps.log(
      authLine.inviteCreated(
        invite.id,
        user.userId,
        invite.grants.map((g) => g.tool),
        invite.grants.reduce((n, g) => n + (g.projects?.length ?? 0), 0),
        invite.expiresAt,
      ),
    );
    return c.json({ invite: dto(deps.listInvites.viewOf(invite)) }, 201);
  });

  api.route("POST", "/api/admin/invites/:id/stop", { tool: "admin", access: "write" }, (c: Context) => {
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const raw = c.req.param("id") ?? "";
    if (!/^\d+$/.test(raw)) return c.json({ error: "invite_not_found" }, 404);
    const result = deps.stopInvite.stop(Number(raw), user.userId);
    if (!result.ok) return c.json({ error: result.error }, result.error === "invite_not_found" ? 404 : 409);
    deps.log(authLine.inviteStopped(result.invite.id, user.userId));
    return c.json({ invite: dto(deps.listInvites.viewOf(result.invite)) });
  });
}
