import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { AllowedWorkspaceRepository } from "../application/allowed-workspace-repository.port.ts";
import type { AllowedWorkspace } from "../domain/allowed-workspace.ts";
import type { SlackAllowedDomain } from "../domain/slack-workspace.ts";

type Row = { id: number; name: string; host: string; added_at: string };

/** Bảng `catchup_workspace` (migration 0047). `host` đã qua domain lúc ghi. */
export class SqliteAllowedWorkspaceRepository implements AllowedWorkspaceRepository {
  constructor(private readonly db: Database) {}

  list(): readonly AllowedWorkspace[] {
    const rows = this.db.raw.prepare("SELECT id, name, host, added_at FROM catchup_workspace ORDER BY id").all() as Row[];
    return rows.map((r) => ({ id: r.id, name: r.name, host: r.host as SlackAllowedDomain, addedAt: r.added_at }));
  }

  add(workspace: Omit<AllowedWorkspace, "id">, by: number): number {
    const { lastInsertRowid } = this.db.raw
      .prepare("INSERT INTO catchup_workspace (name, host, added_at, added_by) VALUES (?, ?, ?, ?)")
      .run(workspace.name, workspace.host, workspace.addedAt, by);
    return Number(lastInsertRowid);
  }

  remove(id: number): boolean {
    return Number(this.db.raw.prepare("DELETE FROM catchup_workspace WHERE id = ?").run(id).changes) > 0;
  }
}
