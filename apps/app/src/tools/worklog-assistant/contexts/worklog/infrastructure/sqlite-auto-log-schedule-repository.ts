import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { AutoLogScheduleRepository, StoredAutoLog } from "../application/auto-log-schedule-repository.port.ts";
import { AUTO_LOG_THRESHOLD, type AutoLogDay, type AutoLogSchedule } from "../domain/auto-log-schedule.ts";

type ScheduleRow = { enabled: number; threshold_minutes: number; first_enabled_at: string | null; hint_dismissed_at: string | null; checked_until: string | null };
type DayRow = { weekday: number; time: string; run_on: string };

/** Bảng `worklog_auto_log_schedule`, `worklog_auto_log_day` (migration 0058, 205; 0059, 206). */
export class SqliteAutoLogScheduleRepository implements AutoLogScheduleRepository {
  constructor(private readonly db: Database) {}

  of(userId: number): StoredAutoLog {
    const row = this.db.raw
      .prepare("SELECT enabled, threshold_minutes, first_enabled_at, hint_dismissed_at, checked_until FROM worklog_auto_log_schedule WHERE user_id = ?")
      .get(userId) as ScheduleRow | undefined;
    if (row === undefined) return { schedule: null, everEnabled: false, hintDismissed: false, checkedUntil: null };
    const rows = this.db.raw.prepare("SELECT weekday, time, run_on FROM worklog_auto_log_day WHERE user_id = ? ORDER BY weekday").all(userId) as unknown as DayRow[];
    // Ghi chỉ qua domain, CHECK của bảng giữ miền giá trị.
    const days = rows.map((d) => ({ weekday: d.weekday, time: d.time, when: d.run_on }) as AutoLogDay);
    return {
      schedule: days.length === 0 ? null : { enabled: row.enabled === 1, days, thresholdMinutes: row.threshold_minutes },
      everEnabled: row.first_enabled_at !== null,
      hintDismissed: row.hint_dismissed_at !== null,
      checkedUntil: row.checked_until,
    };
  }

  save(userId: number, schedule: AutoLogSchedule, at: string): void {
    this.db.raw
      .prepare(
        `INSERT INTO worklog_auto_log_schedule (user_id, enabled, threshold_minutes, first_enabled_at, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET enabled = excluded.enabled, threshold_minutes = excluded.threshold_minutes,
           first_enabled_at = COALESCE(first_enabled_at, excluded.first_enabled_at), updated_at = excluded.updated_at`,
      )
      .run(userId, schedule.enabled ? 1 : 0, schedule.thresholdMinutes, schedule.enabled ? at : null, at);
    this.db.raw.prepare("DELETE FROM worklog_auto_log_day WHERE user_id = ?").run(userId);
    const insert = this.db.raw.prepare("INSERT INTO worklog_auto_log_day (user_id, weekday, time, run_on) VALUES (?, ?, ?, ?)");
    for (const d of schedule.days) insert.run(userId, d.weekday, d.time, d.when);
  }

  turnOff(userId: number, at: string): void {
    this.db.raw.prepare("UPDATE worklog_auto_log_schedule SET enabled = 0, updated_at = ? WHERE user_id = ? AND enabled = 1").run(at, userId);
  }

  dismissHint(userId: number, at: string): void {
    this.db.raw
      .prepare(
        `INSERT INTO worklog_auto_log_schedule (user_id, enabled, threshold_minutes, hint_dismissed_at, updated_at) VALUES (?, 0, ?, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET hint_dismissed_at = COALESCE(hint_dismissed_at, excluded.hint_dismissed_at)`,
      )
      .run(userId, AUTO_LOG_THRESHOLD.defaultMinutes, at, at);
  }

  setCheckedUntil(userId: number, at: string): void {
    this.db.raw.prepare("UPDATE worklog_auto_log_schedule SET checked_until = ? WHERE user_id = ?").run(at, userId);
  }

  enabledUserIds(): number[] {
    const rows = this.db.raw.prepare("SELECT user_id FROM worklog_auto_log_schedule WHERE enabled = 1 ORDER BY user_id").all() as unknown as Array<{ user_id: number }>;
    return rows.map((r) => r.user_id);
  }
}
