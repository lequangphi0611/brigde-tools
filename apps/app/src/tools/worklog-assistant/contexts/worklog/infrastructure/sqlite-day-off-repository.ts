import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { DayOffRepository } from "../application/day-off-repository.port.ts";
import type { VnDate } from "../domain/vn-date.ts";

/** Bảng `worklog_day_off` (migration 0021, 091 D-4). */
export class SqliteDayOffRepository implements DayOffRepository {
  constructor(private readonly db: Database) {}

  listBetween(userId: number, from: VnDate, to: VnDate): VnDate[] {
    const rows = this.db.raw.prepare("SELECT day FROM worklog_day_off WHERE user_id = ? AND day BETWEEN ? AND ? ORDER BY day").all(userId, from, to) as unknown as Array<{ day: string }>;
    return rows.map((r) => r.day as VnDate);
  }

  mark(userId: number, date: VnDate, at: string): void {
    this.db.raw.prepare("INSERT INTO worklog_day_off (user_id, day, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id, day) DO NOTHING").run(userId, date, at);
  }

  unmark(userId: number, date: VnDate): void {
    this.db.raw.prepare("DELETE FROM worklog_day_off WHERE user_id = ? AND day = ?").run(userId, date);
  }
}
