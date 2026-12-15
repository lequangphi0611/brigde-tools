import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { ReminderTimeRepository } from "../application/reminder-time-repository.port.ts";
import type { ReminderTime } from "../domain/reminder-time.ts";

/** Bảng `worklog_reminder_time` (migration 0022, 092 D-5). */
export class SqliteReminderTimeRepository implements ReminderTimeRepository {
  constructor(private readonly db: Database) {}

  listOf(userId: number): ReminderTime[] {
    const rows = this.db.raw.prepare("SELECT time FROM worklog_reminder_time WHERE user_id = ? ORDER BY time").all(userId) as unknown as Array<{ time: string }>;
    return rows.map((r) => r.time as ReminderTime);
  }

  replace(userId: number, times: readonly ReminderTime[], at: string): void {
    this.db.transaction(() => {
      this.db.raw.prepare("DELETE FROM worklog_reminder_time WHERE user_id = ?").run(userId);
      const insert = this.db.raw.prepare("INSERT INTO worklog_reminder_time (user_id, time, created_at) VALUES (?, ?, ?)");
      for (const time of times) insert.run(userId, time, at);
    });
  }
}
