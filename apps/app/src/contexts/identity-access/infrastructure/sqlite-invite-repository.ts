import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import type { InviteRepository, NewInvite } from "../application/invite-repository.port.ts";
import type { Invite, InviteId } from "../domain/invite.ts";
import type { UserId } from "../domain/session.ts";
import type { ToolGrant } from "../domain/tool-access.ts";

interface Row {
  id: number;
  token: string;
  grants: string;
  created_by: number;
  created_at: string;
  expires_at: string | null;
  stopped_at: string | null;
  stopped_by: number | null;
}

function parseGrants(json: string): ToolGrant[] {
  const value: unknown = JSON.parse(json);
  if (!Array.isArray(value)) throw new Error("invite_link.grants không phải mảng");
  return value.map((g: unknown) => {
    const o = g as { tool?: unknown; projects?: unknown };
    if (typeof o?.tool !== "string") throw new Error("invite_link.grants hỏng");
    if (o.projects === null) return { tool: o.tool, projects: null };
    if (!Array.isArray(o.projects) || o.projects.some((p) => typeof p !== "string")) throw new Error("invite_link.grants hỏng");
    return { tool: o.tool, projects: o.projects as string[] };
  });
}

const toInvite = (r: Row): Invite => ({
  id: r.id,
  token: r.token,
  grants: parseGrants(r.grants),
  createdBy: r.created_by,
  createdAt: r.created_at,
  expiresAt: r.expires_at,
  stoppedAt: r.stopped_at,
  stoppedBy: r.stopped_by,
});

export class SqliteInviteRepository implements InviteRepository {
  constructor(private readonly db: Database) {}

  add(invite: NewInvite): InviteId {
    const res = this.db.raw
      .prepare("INSERT INTO invite_link (token, grants, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
      .run(invite.token, JSON.stringify(invite.grants), invite.createdBy, invite.createdAt, invite.expiresAt);
    return Number(res.lastInsertRowid);
  }

  findById(id: InviteId): Invite | null {
    const row = this.db.raw.prepare("SELECT * FROM invite_link WHERE id = ?").get(id) as Row | undefined;
    return row ? toInvite(row) : null;
  }

  findByToken(token: string): Invite | null {
    const row = this.db.raw.prepare("SELECT * FROM invite_link WHERE token = ?").get(token) as Row | undefined;
    return row ? toInvite(row) : null;
  }

  recordSignup(userId: UserId, inviteId: InviteId, at: string): void {
    this.db.raw.prepare("INSERT INTO invite_signup (user_id, invite_id, created_at) VALUES (?, ?, ?)").run(userId, inviteId, at);
  }

  signupCounts(): ReadonlyMap<InviteId, number> {
    const rows = this.db.raw.prepare("SELECT invite_id, count(*) AS n FROM invite_signup GROUP BY invite_id").all() as unknown as Array<{ invite_id: number; n: number }>;
    return new Map(rows.map((r) => [r.invite_id, r.n]));
  }

  signupSources(): ReadonlyMap<UserId, InviteId> {
    const rows = this.db.raw.prepare("SELECT user_id, invite_id FROM invite_signup").all() as unknown as Array<{ user_id: number; invite_id: number }>;
    return new Map(rows.map((r) => [r.user_id, r.invite_id]));
  }

  signupCountOf(inviteId: InviteId): number {
    const row = this.db.raw.prepare("SELECT count(*) AS n FROM invite_signup WHERE invite_id = ?").get(inviteId) as { n: number };
    return row.n;
  }

  list(): Invite[] {
    return (this.db.raw.prepare("SELECT * FROM invite_link ORDER BY created_at DESC, id DESC").all() as unknown as Row[]).map(toInvite);
  }

  markStopped(id: InviteId, at: string, by: UserId): void {
    this.db.raw.prepare("UPDATE invite_link SET stopped_at = ?, stopped_by = ? WHERE id = ?").run(at, by, id);
  }

  removeProjectFromTemplates(tool: string, projectId: string): number {
    const rows = this.db.raw.prepare("SELECT id, grants FROM invite_link").all() as unknown as Array<{ id: number; grants: string }>;
    const update = this.db.raw.prepare("UPDATE invite_link SET grants = ? WHERE id = ?");
    let changed = 0;
    for (const row of rows) {
      const grants = parseGrants(row.grants);
      if (!grants.some((g) => g.tool === tool && g.projects?.includes(projectId))) continue;
      const next = grants.map((g) => (g.tool === tool && g.projects !== null ? { tool: g.tool, projects: g.projects.filter((p) => p !== projectId) } : g));
      update.run(JSON.stringify(next), row.id);
      changed += 1;
    }
    return changed;
  }
}
