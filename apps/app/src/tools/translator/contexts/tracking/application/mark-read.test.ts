import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { TranslationReady } from "../../../shared/events/translation-events.ts";
import { InProcessEventBus } from "../../../../../shared/infrastructure/events/in-process-event-bus.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { trackedProjectId, type StoredIssue } from "../domain/issue.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { MarkAllRead, MarkIssueRead, MarkIssueUnread } from "./mark-read.ts";
import { MarkUnreadOnTranslationReady } from "./mark-unread-on-translation-ready.ts";

const pid = trackedProjectId({ owner: "fake", ownerType: "org", number: 1 });
const T1 = "2026-12-01T03:00:00.000Z";
const T2 = "2026-12-01T04:00:00.000Z";
const issue = (id: string, over: Partial<StoredIssue> = {}): StoredIssue => ({
  id, projectId: pid, ghUpdatedAt: "2026-11-20T10:00:00Z", closed: false, contentsLoaded: true, repo: "acme/web", number: 12, url: "u", assignees: [], ...over,
});
const ready = (issueId: string, at: string, reason: "edited" | "requested" = "edited"): TranslationReady => ({
  type: "TranslationReady", projectId: pid, issueId, contents: [{ contentId: `title:${issueId}`, reason }], occurredAt: at,
});

describe("read state use cases + handler", () => {
  let repo: SqliteTrackingRepository;
  let uow: SqliteUnitOfWork;
  let clock: ControllableClock;
  let handler: MarkUnreadOnTranslationReady;
  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    uow = new SqliteUnitOfWork(db);
    clock = new ControllableClock();
    repo.ensureProject({ id: pid, owner: "fake", ownerType: "org", number: 1 });
    repo.saveIssue(issue("A"));
    handler = new MarkUnreadOnTranslationReady(repo);
  });
  const deps = () => ({ repository: repo, unitOfWork: uow, clock });

  it("AC-A17: TranslationReady -> chưa đọc; lần hai giữ unreadSince; issue lạ không ném", () => {
    handler.handle(ready("A", T1));
    expect(repo.getReadState("A")).toEqual({ unreadSince: T1, lastTranslatedAt: T1 });
    handler.handle(ready("A", T2, "requested"));
    expect(repo.getReadState("A")).toEqual({ unreadSince: T1, lastTranslatedAt: T2 });
    expect(() => handler.handle(ready("khong-co", T1))).not.toThrow();
    expect(repo.countUnread()).toBe(1);
  });

  it("AC-A17: handler qua bus trong transaction của worker, issue không có trong bảng thì transaction vẫn commit", () => {
    const bus = new InProcessEventBus();
    bus.subscribe("TranslationReady", handler.handle);
    uow.run(() => {
      repo.saveIssue(issue("B"));
      bus.publish([ready("khong-co", T1), ready("B", T1)]);
    });
    expect(repo.getReadState("B")).toEqual({ unreadSince: T1, lastTranslatedAt: T1 });
    expect(repo.getReadState("khong-co")).toBeUndefined();
  });

  it("AC-A12: bản dịch T2 đến sau khi UI thấy T1 thì MarkAllRead/MarkIssueRead(T1) không nuốt", () => {
    handler.handle(ready("A", T1));
    handler.handle(ready("A", T2));
    expect(new MarkAllRead(deps()).run(T1)).toEqual({ marked: 0 });
    expect(new MarkIssueRead(deps()).run("A", T1)).toEqual({ kind: "ok", unread: true });
    expect(repo.getReadState("A")?.lastTranslatedAt).toBe(T2);
    expect(new MarkIssueRead(deps()).run("A", T2)).toEqual({ kind: "ok", unread: false });
  });

  it("upTo = null với lastTranslatedAt = null thì đã đọc (đánh dấu chưa đọc tay)", () => {
    clock.set(T1);
    expect(new MarkIssueUnread(deps()).run("A")).toEqual({ kind: "ok", unread: true });
    expect(repo.getReadState("A")).toEqual({ unreadSince: T1, lastTranslatedAt: null });
    expect(new MarkIssueRead(deps()).run("A", null)).toEqual({ kind: "ok", unread: false });
  });

  it("MarkAllRead đánh dấu mọi issue được phép và trả số lượng", () => {
    repo.saveIssue(issue("B"));
    handler.handle(ready("A", T1));
    handler.handle(ready("B", T1));
    expect(new MarkAllRead(deps()).run(T1)).toEqual({ marked: 2 });
    expect(repo.countUnread()).toBe(0);
  });

  it("issue không có -> issue_not_found; issue chỉ có mốc -> issue_not_loaded", () => {
    repo.saveIssue(issue("E", { contentsLoaded: false, repo: null, number: null, url: null, assignees: null }));
    for (const run of [(id: string) => new MarkIssueRead(deps()).run(id, null), (id: string) => new MarkIssueUnread(deps()).run(id)]) {
      expect(run("zzz")).toEqual({ kind: "issue_not_found" });
      expect(run("E")).toEqual({ kind: "issue_not_loaded" });
    }
    expect(repo.getReadState("E")?.unreadSince).toBeNull();
  });
});
