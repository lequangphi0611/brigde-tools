import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type {
  CancelledJobs,
  ContentChange,
  JobCounts,
  QueueJobs,
  RetryFailedResult,
  TranslationJobRepository,
  TranslationRequest,
} from "../application/translation-job-repository.port.ts";
import {
  applyChange,
  sameRequester,
  applyRequest,
  type JobItemReason,
  jobPriority,
  mergeRetried,
  mergeFailed,
  releaseJob,
  type ContentTranslation,
  type JobErrorCode,
  type JobItem,
  type JobKeyRule,
  type JobKeySource,
  type JobStatus,
  type TranslationJob,
  type TranslationRequester,
} from "../domain/translation-job.ts";

interface JobRow {
  id: number;
  project_id: string;
  issue_id: string;
  status: JobStatus;
  priority: number;
  attempts: number;
  next_attempt_at: string | null;
  waiting_since: string | null;
  last_error: JobErrorCode | null;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  cancel_requested_at: string | null;
  requester_user_id: number | null;
  requester_key_rule: JobKeyRule | null;
  last_key_source: JobKeySource | null;
  held: number;
}

interface TranslationRow {
  content_id: string;
  issue_id: string;
  source_hash: string;
  text: string;
  model: string | null;
  translated_at: string;
}

const toTranslation = (r: TranslationRow): ContentTranslation => ({
  contentId: r.content_id,
  issueId: r.issue_id,
  sourceHash: r.source_hash,
  text: r.text,
  model: r.model,
  translatedAt: r.translated_at,
});

/**
 * `TranslationJobRepository` trên SQLite (bảng `job`, `job_content`, `content_translation`; migration 0004; 0035: người yêu cầu +
 * nguồn key). Thứ tự mục = thứ tự rowid.
 */
export class SqliteTranslationJobRepository implements TranslationJobRepository {
  constructor(private readonly db: Database) {}

  enqueue(change: ContentChange): TranslationJob {
    const incoming: JobItem[] = change.contentIds.map((contentId) => ({ contentId, reason: change.reason }));
    const waiting = this.findWaiting(change.issueId);
    if (waiting) {
      const next = applyChange(waiting, incoming, change.occurredAt);
      this.save(next);
      return next;
    }
    const created = this.db.raw
      .prepare(
        `INSERT INTO job (project_id, issue_id, status, priority, attempts, next_attempt_at, waiting_since, last_error, created_at, updated_at, started_at)
         VALUES (?, ?, 'queued', ?, 0, NULL, ?, NULL, ?, ?, NULL)`,
      )
      .run(change.projectId, change.issueId, jobPriority(incoming), change.occurredAt, change.occurredAt, change.occurredAt);
    const id = Number(created.lastInsertRowid);
    this.replaceItems(id, incoming);
    return this.mustGet(id);
  }

  requestTranslation(request: TranslationRequest): TranslationJob {
    const waiting = this.findWaiting(request.issueId);
    if (waiting) {
      const next = applyRequest(waiting, request.contentIds, request.occurredAt, request.requester);
      this.save(next);
      return next;
    }
    const items: JobItem[] = request.contentIds.map((contentId) => ({ contentId, reason: "requested" }));
    const created = this.db.raw
      .prepare(
        `INSERT INTO job (project_id, issue_id, status, priority, attempts, next_attempt_at, waiting_since, last_error, created_at, updated_at, started_at,
           requester_user_id, requester_key_rule)
         VALUES (?, ?, 'queued', ?, 0, NULL, ?, NULL, ?, ?, NULL, ?, ?)`,
      )
      .run(request.projectId, request.issueId, jobPriority(items), request.occurredAt, request.occurredAt, request.occurredAt, request.requester.userId, request.requester.keyRule);
    const id = Number(created.lastInsertRowid);
    this.replaceItems(id, items);
    return this.mustGet(id);
  }

  claimNext(now: string): TranslationJob | undefined {
    const row = this.db.raw
      .prepare(
        `SELECT * FROM job j
         WHERE j.status = 'queued' AND j.held = 0 AND (j.next_attempt_at IS NULL OR j.next_attempt_at <= ?)
           AND NOT EXISTS (SELECT 1 FROM job r WHERE r.issue_id = j.issue_id AND r.status = 'running')
         ORDER BY j.priority DESC, j.created_at, j.id LIMIT 1`,
      )
      .get(now) as JobRow | undefined;
    if (!row) return undefined;
    this.db.raw.prepare("UPDATE job SET status = 'running', attempts = attempts + 1, started_at = ?, updated_at = ? WHERE id = ?").run(now, now, row.id);
    return this.mustGet(row.id);
  }

  complete(jobId: number, translations: readonly ContentTranslation[]): void {
    this.mustBeRunning(jobId);
    const upsert = this.db.raw.prepare(
      `INSERT INTO content_translation (content_id, issue_id, source_hash, text, model, translated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (content_id) DO UPDATE SET issue_id = excluded.issue_id, source_hash = excluded.source_hash, text = excluded.text,
         model = excluded.model, translated_at = excluded.translated_at`,
    );
    for (const t of translations) upsert.run(t.contentId, t.issueId, t.sourceHash, t.text, t.model, t.translatedAt);
    this.drop(jobId);
  }

  reschedule(jobId: number, to: { attempts: number; nextAttemptAt: string; lastError: JobErrorCode }, now: string): void {
    const job = this.mustBeRunning(jobId);
    const retried: TranslationJob = { ...job, status: "queued", attempts: to.attempts, nextAttemptAt: to.nextAttemptAt, waitingSince: to.nextAttemptAt, lastError: to.lastError, updatedAt: now };
    this.settle(job, retried, (target) => mergeRetried(target, retried, now));
  }

  fail(jobId: number, lastError: JobErrorCode, now: string, attempts?: number): void {
    const job = this.mustBeRunning(jobId);
    const failed: TranslationJob = { ...job, status: "failed", lastError, nextAttemptAt: null, updatedAt: now, ...(attempts !== undefined ? { attempts } : {}) };
    this.settle(job, failed, (target) => (lastError === "input_too_large" ? target : mergeFailed(target, failed, now)));
  }

  keepItems(jobId: number, contentIds: readonly string[]): number {
    const job = this.mustGet(jobId);
    const keep = new Set(contentIds);
    const items = job.items.filter((i) => keep.has(i.contentId));
    if (items.length === 0) {
      this.drop(jobId);
      return 0;
    }
    if (items.length !== job.items.length) this.save({ ...job, items, priority: jobPriority(items) });
    return items.length;
  }

  drop(jobId: number): void {
    this.db.raw.prepare("DELETE FROM job WHERE id = ?").run(jobId);
  }

  recover(now: string, maxAttempts: number): number {
    const running = this.db.raw.prepare("SELECT id FROM job WHERE status = 'running' ORDER BY id").all() as Array<{ id: number }>;
    let handled = 0;
    for (const { id } of running) {
      const job = this.mustGet(id);
      if (job.cancelRequestedAt !== null) {
        this.drop(id); // job đang huỷ mà process đã chết: không dịch lại
        continue;
      }
      handled++;
      if (job.attempts >= maxAttempts) {
        const failed: TranslationJob = { ...job, status: "failed", lastError: "internal", nextAttemptAt: null, updatedAt: now };
        this.settle(job, failed, (target) => mergeFailed(target, failed, now));
        continue;
      }
      const queued: TranslationJob = { ...job, status: "queued", nextAttemptAt: null, waitingSince: now, updatedAt: now };
      this.settle(job, queued, (target) => mergeRetried(target, queued, now));
    }
    return handled;
  }

  cancelForIssue(issueId: string, now: string): CancelledJobs {
    const waiting = this.db.raw.prepare("SELECT id FROM job WHERE issue_id = ? AND status IN ('queued', 'failed')").all(issueId) as Array<{ id: number }>;
    for (const { id } of waiting) this.drop(id);
    const running = this.db.raw
      .prepare("SELECT id FROM job WHERE issue_id = ? AND status = 'running' AND cancel_requested_at IS NULL ORDER BY id")
      .all(issueId) as Array<{ id: number }>;
    for (const { id } of running) this.db.raw.prepare("UPDATE job SET cancel_requested_at = ?, updated_at = ? WHERE id = ?").run(now, now, id);
    return { queued: waiting.length, running: running.length, runningJobIds: running.map((r) => r.id) };
  }

  deleteTranslationsForIssues(issueIds: readonly string[], keepContentIds: readonly string[] = []): number {
    let deleted = 0;
    const keep = JSON.stringify(keepContentIds);
    for (let i = 0; i < issueIds.length; i += 500) {
      const chunk = issueIds.slice(i, i + 500);
      const r = this.db.raw.prepare(`DELETE FROM content_translation WHERE issue_id IN (${chunk.map(() => "?").join(",")}) AND content_id NOT IN (SELECT value FROM json_each(?))`).run(...chunk, keep);
      deleted += Number(r.changes);
    }
    return deleted;
  }

  busyIssues(issueIds: readonly string[], since: string): Set<string> {
    const wanted = new Set(issueIds);
    const rows = this.db.raw.prepare("SELECT DISTINCT issue_id FROM job WHERE status <> 'failed' OR updated_at > ?").all(since) as Array<{ issue_id: string }>;
    return new Set(rows.map((r) => r.issue_id).filter((id) => wanted.has(id)));
  }

  translationBytesOf(issueIds: readonly string[], exceptContentIds: readonly string[]): Map<string, number> {
    const out = new Map<string, number>();
    const except = JSON.stringify(exceptContentIds);
    for (let i = 0; i < issueIds.length; i += 500) {
      const chunk = issueIds.slice(i, i + 500);
      const rows = this.db.raw
        .prepare(`SELECT issue_id, SUM(octet_length(text)) AS bytes FROM content_translation WHERE issue_id IN (${chunk.map(() => "?").join(",")}) AND content_id NOT IN (SELECT value FROM json_each(?)) GROUP BY issue_id`)
        .all(...chunk, except) as Array<{ issue_id: string; bytes: number }>;
      for (const r of rows) out.set(r.issue_id, r.bytes);
    }
    return out;
  }

  retryFailed(jobId: number, now: string, requester: TranslationRequester): RetryFailedResult {
    const found = this.get(jobId);
    if (!found) return "not_found";
    if (found.status !== "failed") return "not_failed";
    const job = releaseJob(found, now);
    const lastKeySource = sameRequester(job.requester, requester) ? job.lastKeySource : null;
    this.save({ ...job, status: "queued", attempts: 0, nextAttemptAt: null, waitingSince: now, lastError: null, requester, lastKeySource, updatedAt: now });
    return "ok";
  }

  hold(issueIds: readonly string[]): void {
    for (let i = 0; i < issueIds.length; i += 500) {
      const chunk = issueIds.slice(i, i + 500);
      this.db.raw
        .prepare(
          `UPDATE job SET held = 1 WHERE issue_id IN (${chunk.map(() => "?").join(",")})
             AND NOT EXISTS (SELECT 1 FROM job_content c WHERE c.job_id = job.id AND c.reason = 'requested')`,
        )
        .run(...chunk);
    }
  }

  release(issueIds: readonly string[], now: string): void {
    const held = this.db.raw.prepare("SELECT * FROM job WHERE held = 1").all() as unknown as JobRow[];
    if (held.length === 0) return;
    const wanted = new Set(issueIds);
    for (const row of held) if (wanted.has(row.issue_id)) this.save(releaseJob(this.toJob(row), now));
  }

  recordKeySource(jobId: number, keySource: JobKeySource): void {
    this.mustBeRunning(jobId);
    this.db.raw.prepare("UPDATE job SET last_key_source = ? WHERE id = ?").run(keySource, jobId);
  }

  listQueue(): QueueJobs {
    const rows = this.db.raw.prepare("SELECT * FROM job ORDER BY id").all() as unknown as JobRow[];
    const jobs = rows.map((r) => this.toJob(r));
    const byStart = (a: TranslationJob, b: TranslationJob) => (a.startedAt ?? "").localeCompare(b.startedAt ?? "") || a.id - b.id;
    const byTurn = (a: TranslationJob, b: TranslationJob) => b.priority - a.priority || a.createdAt.localeCompare(b.createdAt) || a.id - b.id;
    return {
      running: jobs.filter((j) => j.status === "running").sort(byStart),
      waiting: jobs.filter((j) => j.status === "queued" && !j.held).sort(byTurn),
      failed: jobs.filter((j) => j.status === "failed").sort((a, b) => a.updatedAt.localeCompare(b.updatedAt) || a.id - b.id),
      held: jobs.filter((j) => j.status === "queued" && j.held).length,
    };
  }

  earliestNextAttemptAt(now: string): string | undefined {
    const row = this.db.raw
      .prepare("SELECT MIN(next_attempt_at) AS at FROM job WHERE status = 'queued' AND held = 0 AND next_attempt_at > ?")
      .get(now) as { at: string | null } | undefined;
    return row?.at ?? undefined;
  }

  longestWaitingSince(now: string): string | undefined {
    const row = this.db.raw
      .prepare(
        `SELECT MIN(COALESCE(j.waiting_since, j.created_at)) AS at FROM job j
         WHERE j.status = 'queued' AND j.held = 0 AND (j.next_attempt_at IS NULL OR j.next_attempt_at <= ?)`,
      )
      .get(now) as { at: string | null } | undefined;
    return row?.at ?? undefined;
  }

  countQueued(now: string): { ready: number; later: number } {
    const row = this.db.raw.prepare("SELECT count(*) AS n, COALESCE(SUM(next_attempt_at > ?), 0) AS later FROM job WHERE status = 'queued' AND held = 0").get(now) as { n: number; later: number };
    return { ready: row.n - row.later, later: row.later };
  }

  readyIssueIds(now: string): string[] {
    const rows = this.db.raw.prepare("SELECT issue_id FROM job WHERE status = 'queued' AND held = 0 AND (next_attempt_at IS NULL OR next_attempt_at <= ?) ORDER BY id").all(now) as Array<{ issue_id: string }>;
    return rows.map((r) => r.issue_id);
  }

  translationFootprint(issueIds: readonly string[], since: string): { bytes: number; recent: number } {
    let bytes = 0;
    let recent = 0;
    for (let i = 0; i < issueIds.length; i += 500) {
      const chunk = issueIds.slice(i, i + 500);
      const row = this.db.raw
        .prepare(`SELECT COALESCE(SUM(octet_length(text)), 0) AS bytes, COUNT(CASE WHEN model IS NOT NULL AND translated_at >= ? THEN 1 END) AS recent FROM content_translation WHERE issue_id IN (${chunk.map(() => "?").join(",")})`)
        .get(since, ...chunk) as { bytes: number; recent: number };
      bytes += row.bytes;
      recent += row.recent;
    }
    return { bytes, recent };
  }

  counts(): JobCounts {
    const rows = this.db.raw.prepare("SELECT status, count(*) n FROM job WHERE status <> 'queued' OR held = 0 GROUP BY status").all() as Array<{ status: JobStatus; n: number }>;
    const by = (s: JobStatus) => rows.find((r) => r.status === s)?.n ?? 0;
    return { queued: by("queued"), running: by("running"), failed: by("failed") };
  }

  failedCountsByReason(): Partial<Record<JobErrorCode, number>> {
    const rows = this.db.raw
      .prepare("SELECT last_error code, count(*) n FROM job WHERE status = 'failed' AND last_error IS NOT NULL GROUP BY last_error")
      .all() as Array<{ code: JobErrorCode; n: number }>;
    return Object.fromEntries(rows.map((r) => [r.code, r.n]));
  }

  get(jobId: number): TranslationJob | undefined {
    const row = this.db.raw.prepare("SELECT * FROM job WHERE id = ?").get(jobId) as JobRow | undefined;
    return row && this.toJob(row);
  }

  list(): TranslationJob[] {
    return (this.db.raw.prepare("SELECT * FROM job ORDER BY id").all() as unknown as JobRow[]).map((r) => this.toJob(r));
  }

  getTranslation(contentId: string): ContentTranslation | undefined {
    const r = this.db.raw.prepare("SELECT * FROM content_translation WHERE content_id = ?").get(contentId) as TranslationRow | undefined;
    return r && toTranslation(r);
  }

  listTranslationsForIssue(issueId: string): ContentTranslation[] {
    const rows = this.db.raw.prepare("SELECT * FROM content_translation WHERE issue_id = ? ORDER BY content_id").all(issueId) as unknown as TranslationRow[];
    return rows.map(toTranslation);
  }

  listJobsForIssue(issueId: string): TranslationJob[] {
    return (this.db.raw.prepare("SELECT * FROM job WHERE issue_id = ? ORDER BY id").all(issueId) as unknown as JobRow[]).map((r) => this.toJob(r));
  }

  listTranslations(contentIds: readonly string[]): ContentTranslation[] {
    const out: ContentTranslation[] = [];
    const CHUNK = 500; // dưới giới hạn biến của SQLite
    for (let i = 0; i < contentIds.length; i += CHUNK) {
      const ids = contentIds.slice(i, i + CHUNK);
      const rows = this.db.raw
        .prepare(`SELECT * FROM content_translation WHERE content_id IN (${ids.map(() => "?").join(",")}) ORDER BY content_id`)
        .all(...ids) as unknown as TranslationRow[];
      out.push(...rows.map(toTranslation));
    }
    return out;
  }

  /** Job running đổi sang `next` (queued hoặc failed): nếu issue đã có job queued khác thì gộp vào đó và xoá job này; ngược lại ghi đè. */
  private settle(current: TranslationJob, next: TranslationJob, merge: (target: TranslationJob) => TranslationJob): void {
    const target = this.findWaiting(current.issueId);
    if (target && target.id !== current.id) {
      if (target.status !== "queued") throw new Error("job failed cùng tồn tại với job running của issue");
      this.drop(current.id);
      this.save(merge(target));
    } else {
      this.save(next);
    }
  }

  private findWaiting(issueId: string): TranslationJob | undefined {
    const row = this.db.raw.prepare("SELECT * FROM job WHERE issue_id = ? AND status IN ('queued', 'failed')").get(issueId) as JobRow | undefined;
    return row && this.toJob(row);
  }

  private save(job: TranslationJob): void {
    this.db.raw
      .prepare(
        `UPDATE job SET status = ?, priority = ?, attempts = ?, next_attempt_at = ?, waiting_since = ?, last_error = ?, created_at = ?, updated_at = ?, started_at = ?,
           requester_user_id = ?, requester_key_rule = ?, last_key_source = ?, held = ? WHERE id = ?`,
      )
      .run(
        job.status,
        job.priority,
        job.attempts,
        job.nextAttemptAt,
        job.waitingSince,
        job.lastError,
        job.createdAt,
        job.updatedAt,
        job.startedAt,
        job.requester?.userId ?? null,
        job.requester?.keyRule ?? null,
        job.lastKeySource,
        job.held ? 1 : 0,
        job.id,
      );
    this.replaceItems(job.id, job.items);
  }

  private replaceItems(jobId: number, items: readonly JobItem[]): void {
    this.db.raw.prepare("DELETE FROM job_content WHERE job_id = ?").run(jobId);
    const insert = this.db.raw.prepare("INSERT INTO job_content (job_id, content_id, reason) VALUES (?, ?, ?)");
    for (const item of items) insert.run(jobId, item.contentId, item.reason);
  }

  /** `complete`/`reschedule`/`fail` chỉ hợp lệ với job đang `running`. */
  private mustBeRunning(jobId: number): TranslationJob {
    const job = this.mustGet(jobId);
    if (job.status !== "running") throw new Error("job không ở trạng thái running");
    return job;
  }

  private mustGet(jobId: number): TranslationJob {
    const job = this.get(jobId);
    if (!job) throw new Error("job không tồn tại");
    return job;
  }

  private toJob(r: JobRow): TranslationJob {
    const items = this.db.raw.prepare("SELECT content_id, reason FROM job_content WHERE job_id = ? ORDER BY rowid").all(r.id) as Array<{
      content_id: string;
      reason: JobItemReason;
    }>;
    return {
      id: r.id,
      projectId: r.project_id,
      issueId: r.issue_id,
      status: r.status,
      priority: r.priority,
      attempts: r.attempts,
      nextAttemptAt: r.next_attempt_at,
      waitingSince: r.waiting_since ?? r.created_at,
      lastError: r.last_error,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      startedAt: r.started_at,
      cancelRequestedAt: r.cancel_requested_at,
      requester: r.requester_user_id !== null && r.requester_key_rule !== null ? { userId: r.requester_user_id, keyRule: r.requester_key_rule } : null,
      lastKeySource: r.last_key_source,
      ...(r.held === 1 ? { held: true } : {}),
      items: items.map((i) => ({ contentId: i.content_id, reason: i.reason })),
    };
  }
}
