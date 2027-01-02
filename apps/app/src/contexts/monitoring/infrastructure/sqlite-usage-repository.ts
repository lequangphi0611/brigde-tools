import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import type { VnDate } from "../../../shared/vn-date.ts";
import type { UsageRepository } from "../application/usage-repository.port.ts";
import type { LastUse, UsageDay, UsagePeak, Use } from "../domain/usage.ts";

/** Bảng `usage_day`, `usage_peak` (migration 0053). Nơi duy nhất ngoài migration nhắc tới hai bảng này. */
export class SqliteUsageRepository implements UsageRepository {
  constructor(private readonly db: Database) {}

  addUse(day: VnDate, use: Use): void {
    const open = use.kind === "open" ? 1 : 0;
    this.db.raw
      .prepare(
        `INSERT INTO usage_day (day, user_id, tool, opens, actions) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (day, user_id, tool) DO UPDATE SET opens = opens + excluded.opens, actions = actions + excluded.actions`,
      )
      .run(day, use.userId, use.tool, open, 1 - open);
  }

  raisePeak(peak: UsagePeak): void {
    this.db.raw
      .prepare(
        `INSERT INTO usage_peak (day, users, at) VALUES (?, ?, ?)
         ON CONFLICT (day) DO UPDATE SET users = excluded.users, at = excluded.at WHERE excluded.users > usage_peak.users`,
      )
      .run(peak.day, peak.users, peak.at);
  }

  deleteBefore(day: VnDate): void {
    this.db.raw.prepare("DELETE FROM usage_day WHERE day < ?").run(day);
    this.db.raw.prepare("DELETE FROM usage_peak WHERE day < ?").run(day);
  }

  daysSince(from: VnDate): UsageDay[] {
    const rows = this.db.raw
      .prepare("SELECT day, user_id, tool, opens, actions FROM usage_day WHERE day >= ? ORDER BY day DESC, user_id, tool")
      .all(from) as unknown as Array<{ day: VnDate; user_id: number; tool: string; opens: number; actions: number }>;
    return rows.map((r) => ({ day: r.day, userId: r.user_id, tool: r.tool, opens: r.opens, actions: r.actions }));
  }

  lastUses(): LastUse[] {
    const rows = this.db.raw.prepare("SELECT user_id, tool, MAX(day) AS day FROM usage_day GROUP BY user_id, tool").all() as unknown as Array<{ user_id: number; tool: string; day: VnDate }>;
    return rows.map((r) => ({ userId: r.user_id, tool: r.tool, day: r.day }));
  }

  firstDay(): VnDate | null {
    return (this.db.raw.prepare("SELECT MIN(day) AS day FROM usage_day").get() as { day: VnDate | null }).day;
  }

  peaksSince(from: VnDate): UsagePeak[] {
    const rows = this.db.raw.prepare("SELECT day, users, at FROM usage_peak WHERE day >= ? ORDER BY day DESC").all(from) as unknown as UsagePeak[];
    return rows.map((r) => ({ day: r.day, users: r.users, at: r.at }));
  }
}
