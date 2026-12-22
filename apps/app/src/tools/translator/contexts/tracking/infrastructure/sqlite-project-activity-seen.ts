import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { ViewerId } from "../../../../../shared/viewer.ts";
import type { ProjectActivitySeen } from "../application/project-activity-seen.port.ts";
import { laterTimestamp } from "../domain/timestamps.ts";

/** `ProjectActivitySeen` trên SQLite (bảng `project_activity_seen`, migration 0037). */
export class SqliteProjectActivitySeen implements ProjectActivitySeen {
  constructor(private readonly db: Database) {}

  get(viewer: ViewerId): string | null {
    const row = this.db.raw.prepare("SELECT seen_up_to FROM project_activity_seen WHERE viewer_id = ?").get(viewer) as { seen_up_to: string } | undefined;
    return row?.seen_up_to ?? null;
  }

  /** Đọc rồi ghi, không mở transaction riêng (đồng bộ, một luồng; gọi được trong `UnitOfWork`). */
  advance(viewer: ViewerId, upTo: string): string {
    const current = this.get(viewer);
    const next = current === null ? upTo : laterTimestamp(current, upTo);
    if (next !== current) {
      this.db.raw
        .prepare("INSERT INTO project_activity_seen (viewer_id, seen_up_to) VALUES (?, ?) ON CONFLICT (viewer_id) DO UPDATE SET seen_up_to = excluded.seen_up_to")
        .run(viewer, next);
    }
    return next;
  }
}
