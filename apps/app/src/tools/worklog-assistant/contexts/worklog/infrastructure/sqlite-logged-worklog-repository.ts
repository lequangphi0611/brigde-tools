import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { MAX_COMMENTS_LOOKUP, type LogBatchCounts, type LogBatchProgress, type LogBatchRow, type LoggedMismatch, type LoggedUndoCounts, type LoggedUndoLine, type LoggedWorklogRecord, type LoggedWorklogRepository, type LogTrigger } from "../application/logged-worklog-repository.port.ts";
import type { LogBatchStop } from "../domain/log-batch.ts";
import type { VnDate } from "../domain/vn-date.ts";
import type { TicketSource } from "../domain/worklog-draft.ts";
import { aiOriginJson, aiOriginOf } from "./sqlite-draft-repository.ts";

type EntryRow = {
  owner_user_id: number;
  batch_id: number;
  draft_entry_id: number;
  date: string;
  issue_key: string;
  jira_worklog_id: string;
  started: string;
  time_spent_seconds: number;
  comment: string;
  work_ref: string | null;
  ticket_source: string | null;
  rule_set_id: number | null;
  rule_version: number | null;
  ai_origin: string | null;
  verify: string | null;
  logged_at: string;
};

type BatchRow = {
  id: number;
  owner_user_id: number;
  started_at: string;
  finished_at: string | null;
  lines: number;
  logged: number;
  failed: number;
  uncertain: number;
  not_attempted: number;
  stopped: string | null;
  verify_warnings: number;
  ai_lines: number;
  kept_ticket: number;
  g2_seconds: number | null;
  triggered_by: string;
};

const verifyOf = (raw: string | null): ("day" | "author")[] => (raw === null ? [] : (raw.split(",") as ("day" | "author")[]));

/** Bản ghi đã log từ một hàng. */
const recordOf = (row: EntryRow): LoggedWorklogRecord => ({
  ownerUserId: row.owner_user_id,
  batchId: row.batch_id,
  draftEntryId: row.draft_entry_id,
  date: row.date as VnDate,
  issueKey: row.issue_key,
  jiraWorklogId: row.jira_worklog_id,
  started: row.started,
  timeSpentSeconds: row.time_spent_seconds,
  comment: row.comment,
  workRef: row.work_ref,
  ticketSource: row.ticket_source as TicketSource | null, // CHECK của bảng giữ miền giá trị
  ruleSetId: row.rule_set_id,
  ruleVersion: row.rule_version,
  aiOrigin: aiOriginOf(row.ai_origin, "worklog_logged_entry.ai_origin"),
  verify: verifyOf(row.verify),
  loggedAt: row.logged_at,
});

/**
 * (207) Lệnh xoá đã gửi mà chưa rõ, và dòng nháp trả lại vẫn mang đúng dấu chưa rõ đó. Người dùng đã xoá dòng, đã xác nhận, hay đã log tay lại dòng
 * (kể cả lần log tay đó cũng chưa rõ: `sending_entry_id`) thì không còn là việc của hoàn tác.
 */
const UNDO_UNSURE = `(e.undo = 'deleting'
  AND EXISTS (SELECT 1 FROM worklog_draft_entry d WHERE d.id = e.undo_entry_id AND d.owner_user_id = e.owner_user_id AND d.uncertain = 1)
  AND NOT EXISTS (SELECT 1 FROM worklog_log_batch b WHERE b.owner_user_id = e.owner_user_id AND b.sending_entry_id = e.undo_entry_id))`;

/** Bảng `worklog_log_batch`, `worklog_logged_entry` (migration 0026, 096 D-10; 0055, 206; 0056, 207). Chỉ composition root dựng. */
export class SqliteLoggedWorklogRepository implements LoggedWorklogRepository {
  constructor(private readonly db: Database) {}

  startBatch(ownerUserId: number, startedAt: string, trigger: LogTrigger): number {
    return Number(this.db.raw.prepare("INSERT INTO worklog_log_batch (owner_user_id, started_at, triggered_by) VALUES (?, ?, ?)").run(ownerUserId, startedAt, trigger).lastInsertRowid);
  }

  setSending(batchId: number, draftEntryId: number | null): void {
    this.db.raw.prepare("UPDATE worklog_log_batch SET sending_entry_id = ? WHERE id = ?").run(draftEntryId, batchId);
  }

  progressOf(batchId: number): LogBatchProgress {
    const logged = this.db.raw
      .prepare("SELECT COUNT(*) AS lines, COALESCE(SUM(time_spent_seconds), 0) AS seconds, COUNT(verify) AS checks FROM worklog_logged_entry WHERE batch_id = ?")
      .get(batchId) as { lines: number; seconds: number; checks: number };
    const batch = this.db.raw.prepare("SELECT sending_entry_id FROM worklog_log_batch WHERE id = ?").get(batchId) as { sending_entry_id: number | null } | undefined;
    return { loggedLines: logged.lines, loggedMinutes: Math.round(logged.seconds / 60), checkLines: logged.checks, sendingEntryId: batch?.sending_entry_id ?? null };
  }

  mismatchesOf(ownerUserId: number, batchId: number): LoggedMismatch[] {
    const rows = this.db.raw
      .prepare("SELECT issue_key, verify FROM worklog_logged_entry WHERE owner_user_id = ? AND batch_id = ? AND verify IS NOT NULL AND undo IS NOT 'undone' ORDER BY id")
      .all(ownerUserId, batchId) as unknown as Array<{ issue_key: string; verify: string }>;
    return rows.map((r) => ({ issueKey: r.issue_key, checks: verifyOf(r.verify) }));
  }

  undoLinesOf(ownerUserId: number, batchId: number): LoggedUndoLine[] {
    const rows = this.db.raw
      .prepare(`SELECT e.*, ${UNDO_UNSURE} AS unsure FROM worklog_logged_entry e WHERE e.owner_user_id = ? AND e.batch_id = ? ORDER BY e.id`)
      .all(ownerUserId, batchId) as unknown as Array<EntryRow & { id: number; undo: string | null; undo_entry_id: number | null; unsure: number }>;
    return rows.map((row) => ({ loggedEntryId: row.id, record: recordOf(row), state: row.undo === null ? "none" : row.unsure === 1 ? "unsure" : "closed", draftEntryId: row.undo_entry_id }));
  }

  undoCountsOf(batchId: number): LoggedUndoCounts {
    const row = this.db.raw
      .prepare(
        `SELECT COUNT(CASE WHEN e.undo = 'undone' THEN 1 END) AS undone, COALESCE(SUM(CASE WHEN e.undo = 'undone' THEN e.time_spent_seconds END), 0) AS seconds,
           COUNT(CASE WHEN ${UNDO_UNSURE} THEN 1 END) AS unsure, COUNT(CASE WHEN e.undo IS NULL THEN 1 END) AS untouched
         FROM worklog_logged_entry e WHERE e.batch_id = ?`,
      )
      .get(batchId) as { undone: number; seconds: number; unsure: number; untouched: number };
    return { undoneLines: row.undone, undoneMinutes: Math.round(row.seconds / 60), uncertainLines: row.unsure, openLines: row.untouched + row.unsure };
  }

  startUndo(loggedEntryId: number, draftEntryId: number): void {
    this.db.raw.prepare("UPDATE worklog_logged_entry SET undo = 'deleting', undo_entry_id = ? WHERE id = ?").run(draftEntryId, loggedEntryId);
  }

  cancelUndo(loggedEntryId: number): void {
    this.db.raw.prepare("UPDATE worklog_logged_entry SET undo = NULL, undo_entry_id = NULL WHERE id = ?").run(loggedEntryId);
  }

  finishUndo(loggedEntryId: number, at: string): void {
    this.db.raw.prepare("UPDATE worklog_logged_entry SET undo = 'undone', undone_at = ? WHERE id = ?").run(at, loggedEntryId);
  }

  recordLogged(r: LoggedWorklogRecord): number {
    const result = this.db.raw
      .prepare(
        "INSERT INTO worklog_logged_entry (owner_user_id, batch_id, draft_entry_id, date, issue_key, jira_worklog_id, started, time_spent_seconds, comment, work_ref, ticket_source, rule_set_id, rule_version, ai_origin, verify, logged_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        r.ownerUserId,
        r.batchId,
        r.draftEntryId,
        r.date,
        r.issueKey,
        r.jiraWorklogId,
        r.started,
        r.timeSpentSeconds,
        r.comment,
        r.workRef,
        r.ticketSource,
        r.ruleSetId,
        r.ruleVersion,
        aiOriginJson(r.aiOrigin),
        r.verify.length === 0 ? null : r.verify.join(","),
        r.loggedAt,
      );
    return Number(result.lastInsertRowid);
  }

  finishBatch(batchId: number, c: LogBatchCounts): void {
    this.db.raw
      .prepare(
        "UPDATE worklog_log_batch SET finished_at = ?, lines = ?, logged = ?, failed = ?, uncertain = ?, not_attempted = ?, stopped = ?, verify_warnings = ?, ai_lines = ?, kept_ticket = ?, g2_seconds = ? WHERE id = ?",
      )
      .run(c.finishedAt, c.lines, c.logged, c.failed, c.uncertain, c.notAttempted, c.stopped, c.verifyWarnings, c.aiLines, c.keptTicket, c.g2Seconds, batchId);
  }

  recordMoved(ownerUserId: number, jiraWorklogId: string, date: VnDate, started: string): void {
    this.db.raw.prepare("UPDATE worklog_logged_entry SET date = ?, started = ? WHERE owner_user_id = ? AND jira_worklog_id = ?").run(date, started, ownerUserId, jiraWorklogId);
  }

  commentsOf(ownerUserId: number, jiraWorklogIds: readonly string[]): Map<string, string> {
    const ids = [...new Set(jiraWorklogIds)].slice(0, MAX_COMMENTS_LOOKUP);
    const comments = new Map<string, string>();
    if (ids.length === 0) return comments;
    const rows = this.db.raw
      .prepare(`SELECT jira_worklog_id, comment FROM worklog_logged_entry WHERE owner_user_id = ? AND jira_worklog_id IN (${ids.map(() => "?").join(", ")}) ORDER BY id`)
      .all(ownerUserId, ...ids) as unknown as Array<Pick<EntryRow, "jira_worklog_id" | "comment">>;
    for (const row of rows) comments.set(row.jira_worklog_id, row.comment);
    return comments;
  }

  loggedEntriesOf(ownerUserId: number): LoggedWorklogRecord[] {
    const rows = this.db.raw.prepare("SELECT * FROM worklog_logged_entry WHERE owner_user_id = ? ORDER BY id").all(ownerUserId) as unknown as EntryRow[];
    return rows.map(recordOf);
  }

  batchesOf(ownerUserId: number): LogBatchRow[] {
    const rows = this.db.raw.prepare("SELECT * FROM worklog_log_batch WHERE owner_user_id = ? ORDER BY id").all(ownerUserId) as unknown as BatchRow[];
    return rows.map((row) => ({
      id: row.id,
      ownerUserId: row.owner_user_id,
      trigger: row.triggered_by as LogTrigger, // CHECK của bảng giữ miền giá trị
      startedAt: row.started_at,
      counts:
        row.finished_at === null
          ? null
          : {
              finishedAt: row.finished_at,
              lines: row.lines,
              logged: row.logged,
              failed: row.failed,
              uncertain: row.uncertain,
              notAttempted: row.not_attempted,
              stopped: row.stopped as LogBatchStop | null,
              verifyWarnings: row.verify_warnings,
              aiLines: row.ai_lines,
              keptTicket: row.kept_ticket,
              g2Seconds: row.g2_seconds,
            },
    }));
  }
}
