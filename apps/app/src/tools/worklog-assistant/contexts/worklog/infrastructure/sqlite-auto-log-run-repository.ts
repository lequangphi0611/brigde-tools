import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { AutoLogFailure, AutoLogRun, AutoLogRunRepository, AutoLogRunResult, StoredAutoLogOutcome } from "../application/auto-log-run-repository.port.ts";
import type { AutoLogStop } from "../domain/auto-log-run.ts";
import type { LogLineError } from "../domain/log-batch.ts";
import type { VnDate } from "../domain/vn-date.ts";

type RunRow = {
  id: number;
  user_id: number;
  date: string;
  due_at: string;
  claimed_at: string;
  status: string;
  first_tried_at: string | null;
  next_try_at: string | null;
  started_at: string | null;
  batch_id: number | null;
  planned_lines: number | null;
  finished_at: string | null;
  outcome: string | null;
  stopped: string | null;
  logged_lines: number;
  logged_minutes: number;
  left_lines: number;
  uncertain_lines: number;
  check_lines: number;
  guessed_lines: number;
  missing_minutes: number | null;
};

// CHECK của bảng giữ miền giá trị của các cột mã.
const runOf = (r: RunRow): AutoLogRun => ({
  id: r.id,
  userId: r.user_id,
  date: r.date as VnDate,
  dueAt: r.due_at,
  claimedAt: r.claimed_at,
  status: r.status as AutoLogRun["status"],
  firstTriedAt: r.first_tried_at,
  nextTryAt: r.next_try_at,
  startedAt: r.started_at,
  batchId: r.batch_id,
  plannedLines: r.planned_lines,
  finishedAt: r.finished_at,
  result:
    r.outcome === null
      ? null
      : {
          outcome: r.outcome as StoredAutoLogOutcome,
          stopped: r.stopped as AutoLogStop | null,
          loggedLines: r.logged_lines,
          loggedMinutes: r.logged_minutes,
          leftLines: r.left_lines,
          uncertainLines: r.uncertain_lines,
          checkLines: r.check_lines,
          guessedLines: r.guessed_lines,
          missingMinutes: r.missing_minutes,
        },
});

/** Bảng `worklog_auto_log_run`, `worklog_auto_log_failure` (migration 0059, 206). */
export class SqliteAutoLogRunRepository implements AutoLogRunRepository {
  constructor(private readonly db: Database) {}

  claim(userId: number, date: VnDate, dueAt: string, claimedAt: string): boolean {
    const result = this.db.raw
      .prepare("INSERT INTO worklog_auto_log_run (user_id, date, due_at, claimed_at, status) VALUES (?, ?, ?, ?, 'waiting') ON CONFLICT (user_id, date) DO NOTHING")
      .run(userId, date, dueAt, claimedAt);
    return Number(result.changes) === 1;
  }

  of(userId: number, date: VnDate): AutoLogRun | null {
    return this.one("SELECT * FROM worklog_auto_log_run WHERE user_id = ? AND date = ?", userId, date);
  }

  find(id: number): AutoLogRun | null {
    return this.one("SELECT * FROM worklog_auto_log_run WHERE id = ?", id);
  }

  open(): AutoLogRun[] {
    return this.many("SELECT * FROM worklog_auto_log_run WHERE status <> 'done' ORDER BY user_id, date");
  }

  waitingOf(userId: number): AutoLogRun[] {
    return this.many("SELECT * FROM worklog_auto_log_run WHERE user_id = ? AND status = 'waiting' ORDER BY date", userId);
  }

  datesFrom(userId: number, from: VnDate): VnDate[] {
    return this.many("SELECT * FROM worklog_auto_log_run WHERE user_id = ? AND date >= ? ORDER BY date", userId, from).map((r) => r.date);
  }

  remove(id: number): void {
    this.db.raw.prepare("DELETE FROM worklog_auto_log_run WHERE id = ?").run(id);
  }

  start(id: number, at: string): void {
    this.db.raw.prepare("UPDATE worklog_auto_log_run SET status = 'running', started_at = ? WHERE id = ?").run(at, id);
  }

  attachBatch(id: number, batchId: number, plannedLines: number): void {
    this.db.raw.prepare("UPDATE worklog_auto_log_run SET batch_id = ?, planned_lines = ? WHERE id = ?").run(batchId, plannedLines, id);
  }

  wait(id: number, retry: { readonly firstTriedAt: string; readonly nextTryAt: string } | null): void {
    this.db.raw
      .prepare("UPDATE worklog_auto_log_run SET status = 'waiting', batch_id = NULL, planned_lines = NULL, first_tried_at = ?, next_try_at = ? WHERE id = ?")
      .run(retry?.firstTriedAt ?? null, retry?.nextTryAt ?? null, id);
  }

  finish(id: number, r: AutoLogRunResult, failures: readonly AutoLogFailure[], at: string): void {
    this.db.raw
      .prepare(
        `UPDATE worklog_auto_log_run SET status = 'done', next_try_at = NULL, finished_at = ?, outcome = ?, stopped = ?, logged_lines = ?, logged_minutes = ?, left_lines = ?,
           uncertain_lines = ?, check_lines = ?, guessed_lines = ?, missing_minutes = ? WHERE id = ?`,
      )
      .run(at, r.outcome, r.stopped, r.loggedLines, r.loggedMinutes, r.leftLines, r.uncertainLines, r.checkLines, r.guessedLines, r.missingMinutes, id);
    const insert = this.db.raw.prepare("INSERT INTO worklog_auto_log_failure (run_id, entry_id, log_ticket, duration_minutes, description, error) VALUES (?, ?, ?, ?, ?, ?)");
    for (const f of failures) insert.run(id, f.entryId, f.logTicket, f.durationMinutes, f.description, JSON.stringify(f.error));
  }

  failuresOf(id: number): AutoLogFailure[] {
    const rows = this.db.raw.prepare("SELECT entry_id, log_ticket, duration_minutes, description, error FROM worklog_auto_log_failure WHERE run_id = ? ORDER BY entry_id").all(id) as unknown as Array<{
      entry_id: number;
      log_ticket: string;
      duration_minutes: number;
      description: string;
      error: string;
    }>;
    return rows.map((r) => ({ entryId: r.entry_id, logTicket: r.log_ticket, durationMinutes: r.duration_minutes, description: r.description, error: JSON.parse(r.error) as LogLineError }));
  }

  unseen(userId: number, since: string): AutoLogRun[] {
    return this.many("SELECT * FROM worklog_auto_log_run WHERE user_id = ? AND status = 'done' AND outcome <> 'skipped' AND dismissed_at IS NULL AND finished_at >= ? ORDER BY date", userId, since);
  }

  dismiss(userId: number, ids: readonly number[], at: string): void {
    const stmt = this.db.raw.prepare("UPDATE worklog_auto_log_run SET dismissed_at = COALESCE(dismissed_at, ?) WHERE id = ? AND user_id = ? AND status = 'done'");
    for (const id of ids) stmt.run(at, id, userId);
  }

  private one(sql: string, ...args: (string | number)[]): AutoLogRun | null {
    const row = this.db.raw.prepare(sql).get(...args) as unknown as RunRow | undefined;
    return row === undefined ? null : runOf(row);
  }

  private many(sql: string, ...args: (string | number)[]): AutoLogRun[] {
    return (this.db.raw.prepare(sql).all(...args) as unknown as RunRow[]).map(runOf);
  }
}
