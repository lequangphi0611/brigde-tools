import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { ToastRepository } from "../application/toast-repository.port.ts";
import type { ToastErrorCode, ToastKind } from "../domain/toast-kind.ts";
import type { ToastRecord, ToastStatus } from "../domain/toast-record.ts";

interface ToastRow {
  id: number;
  project_id: string;
  issue_id: string;
  kind: ToastKind;
  status: ToastStatus;
  last_error: ToastErrorCode | null;
  created_at: string;
  updated_at: string;
}

const toRecord = (r: ToastRow): ToastRecord => ({
  id: r.id,
  projectId: r.project_id,
  issueId: r.issue_id,
  kind: r.kind,
  status: r.status,
  lastError: r.last_error,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** `ToastRepository` trên SQLite (bảng `toast`, migration 0006). Thời gian do caller (từ `Clock`) đưa vào. */
export class SqliteToastRepository implements ToastRepository {
  constructor(private readonly db: Database) {}

  recordIfAbsent(input: { projectId: string; issueId: string; kind: ToastKind; at: string }): boolean {
    const r = this.db.raw
      .prepare(
        `INSERT INTO toast (project_id, issue_id, kind, status, created_at, updated_at)
         VALUES (?, ?, ?, 'pending', ?, ?) ON CONFLICT (issue_id, kind) DO NOTHING`,
      )
      .run(input.projectId, input.issueId, input.kind, input.at, input.at);
    return Number(r.changes) === 1;
  }

  deleteForIssues(issueIds: readonly string[]): number {
    let deleted = 0;
    for (let i = 0; i < issueIds.length; i += 500) {
      const chunk = issueIds.slice(i, i + 500);
      const r = this.db.raw.prepare(`DELETE FROM toast WHERE issue_id IN (${chunk.map(() => "?").join(", ")})`).run(...chunk);
      deleted += Number(r.changes);
    }
    return deleted;
  }

  claimNextPending(at: string): ToastRecord | undefined {
    const row = this.db.raw
      .prepare("SELECT * FROM toast WHERE status = 'pending' ORDER BY created_at, id LIMIT 1")
      .get() as ToastRow | undefined;
    if (!row) return undefined;
    this.db.raw.prepare("UPDATE toast SET status = 'sending', updated_at = ? WHERE id = ?").run(at, row.id);
    return toRecord({ ...row, status: "sending", updated_at: at });
  }

  markSent(id: number, at: string): void {
    this.db.raw.prepare("UPDATE toast SET status = 'sent', last_error = NULL, updated_at = ? WHERE id = ?").run(at, id);
  }

  markFailed(id: number, code: ToastErrorCode, at: string): void {
    this.db.raw.prepare("UPDATE toast SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?").run(code, at, id);
  }

  failInterrupted(at: string): number {
    const r = this.db.raw
      .prepare("UPDATE toast SET status = 'failed', last_error = 'interrupted', updated_at = ? WHERE status = 'sending'")
      .run(at);
    return Number(r.changes);
  }

  countPending(): number {
    const row = this.db.raw.prepare("SELECT count(*) AS n FROM toast WHERE status = 'pending'").get() as { n: number };
    return Number(row.n);
  }

  get(id: number): ToastRecord | undefined {
    const row = this.db.raw.prepare("SELECT * FROM toast WHERE id = ?").get(id) as ToastRow | undefined;
    return row && toRecord(row);
  }
}
