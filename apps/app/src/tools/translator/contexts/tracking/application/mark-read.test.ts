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

const ALL = { kind: "all" } as const;
const V1 = "user:1";
const V2 = "user:2";
const T3 = "2026-12-01T05:00:00.000Z";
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
  let db: ReturnType<typeof openAppStorage>;
  let repo: SqliteTrackingRepository;
  let uow: SqliteUnitOfWork;
  let clock: ControllableClock;
  let handler: MarkUnreadOnTranslationReady;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    uow = new SqliteUnitOfWork(db);
    clock = new ControllableClock();
    repo.ensureProject({ id: pid, owner: "fake", ownerType: "org", number: 1 });
    repo.saveIssue(issue("A"));
    handler = new MarkUnreadOnTranslationReady(repo);
  });
  const deps = () => ({ repository: repo, unitOfWork: uow, clock });
  const count = (t: string) => (db.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;

  it("AC-A17: TranslationReady → chưa đọc; lần hai đổi lastTranslatedAt; issue lạ không ném", () => {
    handler.handle(ready("A", T1));
    expect(repo.getReadState(V1, "A")).toEqual({ unreadSince: T1, lastTranslatedAt: T1, assignedAt: null });
    handler.handle(ready("A", T2, "requested"));
    expect(repo.getReadState(V1, "A")).toEqual({ unreadSince: T2, lastTranslatedAt: T2, assignedAt: null });
    expect(() => handler.handle(ready("khong-co", T1))).not.toThrow();
    expect(repo.listUnread(V1).map((u) => u.issue.id)).toEqual(["A"]);
  });

  it("AC-A17: handler qua bus trong transaction của worker, issue không có trong bảng thì transaction vẫn commit", () => {
    const bus = new InProcessEventBus();
    bus.subscribe("TranslationReady", handler.handle);
    uow.run(() => {
      repo.saveIssue(issue("B"));
      bus.publish([ready("khong-co", T1), ready("B", T1)]);
    });
    expect(repo.getReadState(V1, "B")).toEqual({ unreadSince: T1, lastTranslatedAt: T1, assignedAt: null });
    expect(repo.getReadState(V1, "khong-co")).toBeUndefined();
  });

  it("103 AC-2: bản dịch mới chỉ đổi lastTranslatedAt, không ghi gì theo người; đọc của v1 không đổi v2", () => {
    handler.handle(ready("A", T1));
    for (const v of [V1, V2]) expect(new MarkIssueRead(deps()).run(v, "A", T1, ALL)).toEqual({ kind: "ok", unread: false });
    const marksBefore = count("issue_read_mark");
    handler.handle(ready("A", T2));
    expect(repo.getLastTranslatedAt("A")).toBe(T2);
    expect(count("issue_read_mark")).toBe(marksBefore);
    expect(count("viewer_read_start")).toBe(0);
    expect(db.raw.prepare("SELECT unread_since FROM issue WHERE id = 'A'").get()).toEqual({ unread_since: null });
    for (const v of [V1, V2]) expect(repo.getReadState(v, "A")).toEqual({ unreadSince: T2, lastTranslatedAt: T2, assignedAt: null });
    expect(new MarkIssueRead(deps()).run(V1, "A", T2, ALL)).toEqual({ kind: "ok", unread: false });
    expect(repo.getReadState(V1, "A")?.unreadSince).toBeNull();
    expect(repo.getReadState(V2, "A")?.unreadSince).toBe(T2);
  });

  it("103 AC-2: TranslationReady chỉ có mục không tính → không đổi gì", () => {
    handler.handle(ready("A", T1));
    handler.handle({ ...ready("A", T2), contents: [] });
    expect(repo.getLastTranslatedAt("A")).toBe(T1);
  });

  it("103: mốc đọc của người xem: bản dịch trước/đúng mốc là đã đọc, sau mốc là chưa đọc", () => {
    handler.handle(ready("A", T1));
    expect(repo.startReadIfAbsent(V1, T2)).toBe(true);
    expect(repo.getReadState(V1, "A")?.unreadSince).toBeNull();
    handler.handle(ready("A", T3));
    expect(repo.getReadState(V1, "A")?.unreadSince).toBe(T3);
  });

  it("AC-A12: bản dịch T2 đến sau khi UI thấy T1 thì MarkAllRead/MarkIssueRead(T1) không nuốt", () => {
    handler.handle(ready("A", T1));
    handler.handle(ready("A", T2));
    expect(new MarkAllRead(deps()).run(V1, T1, ALL)).toEqual({ marked: 0 });
    expect(new MarkIssueRead(deps()).run(V1, "A", T1, ALL)).toEqual({ kind: "ok", unread: true });
    expect(repo.getReadState(V1, "A")?.lastTranslatedAt).toBe(T2);
    expect(new MarkIssueRead(deps()).run(V1, "A", T2, ALL)).toEqual({ kind: "ok", unread: false });
  });

  it("upTo = null với lastTranslatedAt = null thì đã đọc (đánh dấu chưa đọc tay), chỉ dấu của người gọi", () => {
    clock.set(T1);
    expect(new MarkIssueUnread(deps()).run(V1, "A", ALL)).toEqual({ kind: "ok", unread: true });
    expect(repo.getReadState(V1, "A")).toEqual({ unreadSince: T1, lastTranslatedAt: null, assignedAt: null });
    expect(repo.getReadState(V2, "A")).toEqual({ unreadSince: null, lastTranslatedAt: null, assignedAt: null });
    expect(new MarkIssueRead(deps()).run(V1, "A", null, ALL)).toEqual({ kind: "ok", unread: false });
  });

  it("MarkAllRead đánh dấu mọi issue được phép của người gọi và trả số lượng", () => {
    repo.saveIssue(issue("B"));
    handler.handle(ready("A", T1));
    handler.handle(ready("B", T1));
    expect(new MarkAllRead(deps()).run(V1, T1, ALL)).toEqual({ marked: 2 });
    expect(repo.listUnread(V1)).toEqual([]);
    expect(repo.listUnread(V2).map((u) => u.issue.id)).toEqual(["A", "B"]);
  });

  it("issue không có -> issue_not_found; issue chỉ có mốc -> issue_not_loaded", () => {
    repo.saveIssue(issue("E", { contentsLoaded: false, repo: null, number: null, url: null, assignees: null }));
    for (const run of [(id: string) => new MarkIssueRead(deps()).run(V1, id, null, ALL), (id: string) => new MarkIssueUnread(deps()).run(V1, id, ALL)]) {
      expect(run("zzz")).toEqual({ kind: "issue_not_found" });
      expect(run("E")).toEqual({ kind: "issue_not_loaded" });
    }
    expect(repo.getReadState(V1, "E")?.unreadSince).toBeNull();
  });

  it("103: phạm vi only: issue ngoài phạm vi → issue_not_found (như không có); MarkAllRead chỉ ghi dấu issue trong phạm vi", () => {
    const pid2 = trackedProjectId({ owner: "fake", ownerType: "org", number: 2 });
    repo.ensureProject({ id: pid2, owner: "fake", ownerType: "org", number: 2 });
    repo.saveIssue(issue("Y", { projectId: pid2 }));
    repo.saveProjectIssue({ projectId: pid, issueId: "A", closed: false, onBoard: true });
    repo.saveProjectIssue({ projectId: pid2, issueId: "Y", closed: false, onBoard: true });
    handler.handle(ready("A", T1));
    handler.handle(ready("Y", T1));
    const only2 = { kind: "only", projectIds: new Set([pid2]) } as const;
    expect(new MarkIssueRead(deps()).run(V1, "A", T1, only2)).toEqual({ kind: "issue_not_found" });
    expect(new MarkIssueUnread(deps()).run(V1, "A", only2)).toEqual({ kind: "issue_not_found" });
    expect(new MarkAllRead(deps()).run(V1, T1, only2)).toEqual({ marked: 1 });
    expect(repo.getReadMark(V1, "A")).toEqual({ readUpTo: null, unreadSince: null, assignedAt: null });
    expect(repo.getReadMark(V1, "Y")).toEqual({ readUpTo: T1, unreadSince: null, assignedAt: null });
    expect(repo.listUnread(V1).map((u) => u.issue.id)).toEqual(["A"]);
  });
});
