import { beforeEach, describe, expect, it } from "vitest";
import { InProcessEventBus } from "../../../../../shared/infrastructure/events/in-process-event-bus.ts";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { DropToastsOnProjectRemoved } from "../../notification/application/drop-toasts-on-project-removed.ts";
import { SqliteToastRepository } from "../../notification/infrastructure/sqlite-toast-repository.ts";
import { RemoveProject } from "../../tracking/application/remove-project.ts";
import { SqliteTrackingRepository } from "../../tracking/infrastructure/sqlite-tracking-repository.ts";
import { SqliteTranslationJobRepository } from "../infrastructure/sqlite-translation-job-repository.ts";
import { PurgeTranslationsOnProjectRemoved } from "./purge-translations-on-project-removed.ts";

/**
 * 120a AC-11 (phần Translation + Notification): `RemoveProject` phát `ProjectRemoved` trên bus thật, handler của hai context chạy
 * trong cùng transaction, cùng app.db.
 */
const P1 = "org:fake/1";
const P2 = "org:fake/2";
const T0 = "2026-12-01T00:00:00.000Z";
const NOW = "2026-12-16T05:00:00.000Z";
const ADMIN = { userId: 1, scope: { kind: "all" } as const };

describe("120a AC-11 handler ProjectRemoved: Translation phía app + Notification", () => {
  let db: Database;
  let tracking: SqliteTrackingRepository;
  let jobs: SqliteTranslationJobRepository;
  let toasts: SqliteToastRepository;
  let bus: InProcessEventBus;
  let remove: RemoveProject;
  const translationRows = () => db.raw.prepare("SELECT content_id, issue_id FROM content_translation ORDER BY content_id").all();
  const jobRows = () =>
    (db.raw.prepare("SELECT issue_id, status, cancel_requested_at FROM job ORDER BY id").all() as Array<{ issue_id: string; status: string; cancel_requested_at: string | null }>).map(
      (r) => `${r.issue_id}:${r.status}:${r.cancel_requested_at ?? "-"}`,
    );
  const toastIssues = () => (db.raw.prepare("SELECT issue_id FROM toast ORDER BY id").all() as Array<{ issue_id: string }>).map((r) => r.issue_id);
  const snapshot = () => JSON.stringify(["job", "job_content", "content_translation", "toast", "issue", "tracked_project"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all()));

  function seedIssue(id: string, boards: readonly string[]) {
    tracking.saveIssue({ id, projectId: boards[0]!, ghUpdatedAt: T0, closed: false, contentsLoaded: true, repo: "o/r", number: 1, url: `https://x/${id}`, assignees: null });
    for (const p of boards) tracking.saveProjectIssue({ projectId: p, issueId: id, closed: false, onBoard: true });
    db.raw
      .prepare("INSERT INTO content_translation (content_id, issue_id, source_hash, text, model, translated_at) VALUES (?, ?, 'h', 'bản dịch', NULL, ?)")
      .run(`title:${id}`, id, T0);
    toasts.recordIfAbsent({ projectId: boards[0]!, issueId: id, kind: "new_issue", at: T0 });
  }
  const enqueue = (issueId: string, projectId: string) =>
    jobs.enqueue({ projectId, issueId, contentIds: [`title:${issueId}`], reason: "new_issue", occurredAt: T0 });

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    tracking = new SqliteTrackingRepository(db);
    jobs = new SqliteTranslationJobRepository(db);
    toasts = new SqliteToastRepository(db);
    tracking.insertProject({ id: P1, owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [], source: "config", addedBy: null });
    tracking.insertProject({ id: P2, owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: [], source: "app", addedBy: { userId: 7, at: T0 } });
    seedIssue("I_ONLY", [P2]);
    seedIssue("I_ONLY_FAILED", [P2]);
    seedIssue("I_BOTH", [P1, P2]);
    // I_ONLY: một job đang chạy + một job chờ; I_ONLY_FAILED: một job lỗi (mỗi issue tối đa một job chờ/lỗi); I_BOTH: một job chờ.
    enqueue("I_ONLY", P2);
    jobs.claimNext(T0);
    enqueue("I_ONLY", P2);
    enqueue("I_ONLY_FAILED", P2);
    const failing = jobs.claimNext(T0)!;
    jobs.fail(failing.id, "timeout", T0);
    enqueue("I_BOTH", P1);
    bus = new InProcessEventBus();
    bus.subscribe("ProjectRemoved", new PurgeTranslationsOnProjectRemoved(jobs).handle);
    bus.subscribe("ProjectRemoved", new DropToastsOnProjectRemoved(toasts).handle);
    const clock = new ControllableClock();
    clock.set(NOW);
    remove = new RemoveProject({
      repository: tracking,
      audience: { audienceOf: () => new Map(), usernamesOf: () => new Map() },
      unitOfWork: new SqliteUnitOfWork(db),
      publisher: bus,
      clock,
    });
  });

  it("job chờ/lỗi của issue bị xoá bị xoá, job đang chạy có cancelRequestedAt; bản dịch và toast của issue bị xoá mất, của I_BOTH giữ", () => {
    expect(jobRows()).toEqual(["I_ONLY:running:-", "I_ONLY:queued:-", "I_ONLY_FAILED:failed:-", "I_BOTH:queued:-"]);
    expect(remove.run(2, ADMIN)).toEqual({ kind: "removed", seq: 2, purged: 2, kept: 1 });
    expect(jobRows()).toEqual([`I_ONLY:running:${NOW}`, "I_BOTH:queued:-"]);
    expect(translationRows()).toEqual([{ content_id: "title:I_BOTH", issue_id: "I_BOTH" }]);
    expect(toastIssues()).toEqual(["I_BOTH"]);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM job_content jc JOIN job j ON j.id = jc.job_id WHERE j.issue_id = 'I_ONLY_FAILED'").get()).toEqual({ n: 0 });
  });

  it("handler ném → rollback cả việc gỡ (Tracking, job, bản dịch, toast không đổi)", () => {
    bus.subscribe("ProjectRemoved", () => {
      throw new Error("boom");
    });
    const before = snapshot();
    expect(() => remove.run(2, ADMIN)).toThrow("boom");
    expect(snapshot()).toBe(before);
    expect(tracking.getProject(P2)?.removedAt).toBeNull();
  });

  it("deleteTranslationsForIssues chia lô và trả số hàng", () => {
    const ids = Array.from({ length: 1200 }, (_, i) => `Z${i}`);
    const ins = db.raw.prepare("INSERT INTO content_translation (content_id, issue_id, source_hash, text, model, translated_at) VALUES (?, ?, 'h', 't', NULL, ?)");
    for (const id of ids) ins.run(`title:${id}`, id, T0);
    expect(jobs.deleteTranslationsForIssues(ids)).toBe(1200);
    expect(jobs.deleteTranslationsForIssues([])).toBe(0);
    expect(translationRows()).toHaveLength(3);
  });
});
