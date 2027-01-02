import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import type { AddProjectGrantResult, UserAccessRepository } from "../application/user-access-repository.port.ts";
import type { UserId } from "../domain/session.ts";
import type { ProjectRef, ToolGrant } from "../domain/tool-access.ts";

export class SqliteUserAccessRepository implements UserAccessRepository {
  constructor(private readonly db: Database) {}

  grantsOf(userId: UserId): ToolGrant[] {
    const tools = this.db.raw.prepare("SELECT tool FROM user_tool_grant WHERE user_id = ? ORDER BY tool").all(userId) as Array<{ tool: string }>;
    const projects = this.db.raw.prepare("SELECT tool, project_id FROM user_project_grant WHERE user_id = ? ORDER BY tool, project_id").all(userId) as Array<{ tool: string; project_id: string }>;
    return tools.map(({ tool }) => {
      const ids = projects.filter((p) => p.tool === tool).map((p) => p.project_id);
      // Lưu trữ không biết `scope` của tool: không có hàng project thì `[]`; `ReadUserAccess` đổi thành `null` cho tool `scope: "none"`.
      return { tool, projects: ids };
    });
  }

  toolGrantDates(): Array<{ userId: UserId; tool: string; grantedAt: string }> {
    const rows = this.db.raw.prepare("SELECT user_id, tool, granted_at FROM user_tool_grant ORDER BY user_id, tool").all() as Array<{ user_id: number; tool: string; granted_at: string }>;
    return rows.map((r) => ({ userId: r.user_id, tool: r.tool, grantedAt: r.granted_at }));
  }

  replaceGrants(userId: UserId, grants: readonly ToolGrant[], at: string): void {
    const { raw } = this.db;
    const rows = raw.prepare("SELECT tool, granted_at FROM user_tool_grant WHERE user_id = ?").all(userId) as Array<{ tool: string; granted_at: string }>;
    const grantedAt = new Map(rows.map((r) => [r.tool, r.granted_at]));
    raw.prepare("DELETE FROM user_project_grant WHERE user_id = ?").run(userId);
    raw.prepare("DELETE FROM user_tool_grant WHERE user_id = ?").run(userId);
    const addTool = raw.prepare("INSERT INTO user_tool_grant (user_id, tool, granted_at) VALUES (?, ?, ?)");
    const addProject = raw.prepare("INSERT INTO user_project_grant (user_id, tool, project_id) VALUES (?, ?, ?)");
    for (const g of grants) {
      addTool.run(userId, g.tool, grantedAt.get(g.tool) ?? at);
      for (const p of g.projects ?? []) addProject.run(userId, g.tool, p);
    }
  }

  addProjectGrant(userId: UserId, tool: string, projectId: string): AddProjectGrantResult {
    const { raw } = this.db;
    if (raw.prepare("SELECT 1 AS x FROM user_tool_grant WHERE user_id = ? AND tool = ?").get(userId, tool) === undefined) return "no_tool";
    const { changes } = raw.prepare("INSERT INTO user_project_grant (user_id, tool, project_id) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").run(userId, tool, projectId);
    return Number(changes) > 0 ? "added" : "exists";
  }

  removeProjectGrants(tool: string, projectId: string): number {
    const { changes } = this.db.raw.prepare("DELETE FROM user_project_grant WHERE tool = ? AND project_id = ?").run(tool, projectId);
    return Number(changes);
  }

  addToolGrant(userId: UserId, tool: string, projects: readonly ProjectRef[] | null, at: string): void {
    const { raw } = this.db;
    raw.prepare("INSERT INTO user_tool_grant (user_id, tool, granted_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").run(userId, tool, at);
    const addProject = raw.prepare("INSERT INTO user_project_grant (user_id, tool, project_id) VALUES (?, ?, ?) ON CONFLICT DO NOTHING");
    for (const p of projects ?? []) addProject.run(userId, tool, p);
  }
}
