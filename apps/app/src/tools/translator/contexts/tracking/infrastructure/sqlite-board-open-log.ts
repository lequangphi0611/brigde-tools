import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { VnDate } from "../../../../../shared/vn-date.ts";
import type { BoardOpenLog } from "../application/board-open-log.port.ts";

/** `BoardOpenLog` trên SQLite (bảng `project_open_day`, migration 0065). */
export class SqliteBoardOpenLog implements BoardOpenLog {
  constructor(private readonly db: Database) {}

  mark(projectId: string, day: VnDate): boolean {
    return Number(this.db.raw.prepare("INSERT INTO project_open_day (project_id, day) VALUES (?, ?) ON CONFLICT DO NOTHING").run(projectId, day).changes) > 0;
  }

  deleteBefore(day: VnDate): void {
    this.db.raw.prepare("DELETE FROM project_open_day WHERE day < ?").run(day);
  }

  lastOpens(): Map<string, VnDate> {
    const rows = this.db.raw.prepare("SELECT project_id, MAX(day) AS day FROM project_open_day GROUP BY project_id").all() as unknown as Array<{ project_id: string; day: VnDate }>;
    return new Map(rows.map((r) => [r.project_id, r.day]));
  }

  firstDay(): VnDate | null {
    return (this.db.raw.prepare("SELECT MIN(day) AS day FROM project_open_day").get() as { day: VnDate | null }).day;
  }
}
