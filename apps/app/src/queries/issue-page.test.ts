import { beforeEach, describe, expect, it } from "vitest";
import { SqliteTrackingRepository } from "../contexts/tracking/infrastructure/sqlite-tracking-repository.ts";
import { contentHash, type Content } from "../contexts/tracking/domain/content.ts";
import { SqliteTranslationJobRepository } from "../contexts/translation/infrastructure/sqlite-translation-job-repository.ts";
import { openAppStorage } from "../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../test-harness/fakes.ts";
import { SqliteSettingStore } from "../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { SettingQueuePauseStore } from "../contexts/translation/infrastructure/setting-queue-pause-store.ts";
import { IssueListQuery } from "./issue-list.ts";
import { IssuePageQuery } from "./issue-page.ts";

const T = "2026-12-01T03:00:00.000Z";
const issue = (id: string, over = {}) => ({
  id, projectId: "p", ghUpdatedAt: T, closed: false, contentsLoaded: true, repo: "acme/web", number: 12, url: `https://ghes.example/${id}`, assignees: [], ...over,
});
const content = (id: string, kind: Content["kind"], text: string, createdAt: string | null = null): Content => ({
  id, kind, ghId: kind === "comment" ? id : null, author: kind === "comment" ? "tanaka" : null, text, hash: contentHash(text), ghCreatedAt: createdAt, ghUpdatedAt: T,
});

let tracking: SqliteTrackingRepository;
let jobs: SqliteTranslationJobRepository;
let page: IssuePageQuery;
let list: IssueListQuery;
let pause: SettingQueuePauseStore;
beforeEach(() => {
  const db = openAppStorage({ path: ":memory:" });
  tracking = new SqliteTrackingRepository(db);
  jobs = new SqliteTranslationJobRepository(db);
  pause = new SettingQueuePauseStore(new SqliteSettingStore(db));
  const deps = { tracking, jobs, pause, unitOfWork: new SqliteUnitOfWork(db), clock: new ControllableClock() };
  page = new IssuePageQuery(deps);
  list = new IssueListQuery(deps);
  tracking.ensureProject({ id: "p", owner: "o", ownerType: "org", number: 1 });
});

describe("AC-23 IssuePageQuery", () => {
  it("contents theo title, body, comment theo ghCreatedAt rồi id (chèn lộn xộn)", () => {
    tracking.saveIssue(issue("A"));
    tracking.upsertContents("A", [
      content("comment:c3", "comment", "3", "2026-12-01T03:00:30Z"),
      content("comment:c2b", "comment", "2b", "2026-12-01T03:00:10Z"),
      content("body:A", "body", "b"),
      content("comment:c2a", "comment", "2a", "2026-12-01T03:00:10Z"),
      content("title:A", "title", "t"),
    ]);
    expect(page.get("A")!.contents.map((c) => c.id)).toEqual(["title:A", "body:A", "comment:c2a", "comment:c2b", "comment:c3"]);
  });

  it("ghép bản dịch và job của đúng issue, tính stale", () => {
    tracking.saveIssue(issue("A"));
    tracking.saveIssue(issue("B"));
    tracking.upsertContents("A", [content("title:A", "title", "t"), content("body:A", "body", "b")]);
    tracking.upsertContents("B", [content("title:B", "title", "tb")]);
    jobs.enqueue({ projectId: "p", issueId: "A", contentIds: ["title:A", "body:A"], reason: "new_issue", occurredAt: T });
    jobs.enqueue({ projectId: "p", issueId: "B", contentIds: ["title:B"], reason: "new_issue", occurredAt: T });
    const a = jobs.claimNext(T)!;
    expect(a.issueId).toBe("A");
    jobs.complete(a.id, [
      { contentId: "title:A", issueId: "A", sourceHash: contentHash("t"), text: "[vi] t", model: null, translatedAt: T },
      { contentId: "body:A", issueId: "A", sourceHash: "cu", text: "[vi] cu", model: null, translatedAt: T },
    ]);
    const view = page.get("A")!;
    expect(view.contents[0]).toMatchObject({ translation: { text: "[vi] t", stale: false }, job: null });
    expect(view.contents[1]).toMatchObject({ translation: { text: "[vi] cu", stale: true }, job: null });
    expect(page.get("B")!.contents[0]).toMatchObject({ translation: null, job: { state: "queued" } });
  });

  it("id không có -> undefined; issue chỉ có mốc -> contentsLoaded false, contents rỗng", () => {
    expect(page.get("zzz")).toBeUndefined();
    tracking.saveIssue(issue("M", { contentsLoaded: false, repo: null, number: null, url: null }));
    expect(page.get("M")).toEqual({
      issue: { id: "M", projectId: "p", repo: null, number: null, url: null, closed: false, contentsLoaded: false, ghUpdatedAt: T, listening: true },
      contents: [],
      translateNow: { count: 0 },
      read: { unread: false, lastTranslatedAt: null },
      queue: { paused: false, waiting: false },
    });
  });

  it("006b listening theo issue; queue.paused theo cờ; queue.waiting theo job queued của issue", () => {
    tracking.saveIssue(issue("A"));
    tracking.saveIssue(issue("B"));
    tracking.upsertContents("A", [content("title:A", "title", "t")]);
    tracking.upsertContents("B", [content("title:B", "title", "t")]);
    jobs.enqueue({ projectId: "p", issueId: "B", contentIds: ["title:B"], reason: "new_issue", occurredAt: T });
    expect(page.get("A")).toMatchObject({ issue: { listening: true }, queue: { paused: false, waiting: false } });
    tracking.setListening("A", false);
    pause.setPaused(true);
    expect(page.get("A")).toMatchObject({ issue: { listening: false }, queue: { paused: true, waiting: false } });
    expect(page.get("B")).toMatchObject({ issue: { listening: true }, queue: { paused: true, waiting: true } });
    jobs.claimNext(T);
    expect(page.get("B")!.queue.waiting).toBe(false); // đang chạy không phải đang chờ
  });

  it("011 translateNow.count: theo translateNowSelection (chưa dịch, cũ, lỗi tính; rỗng, đang chờ, hiện hành không)", () => {
    tracking.saveIssue(issue("A"));
    tracking.upsertContents("A", [
      content("title:A", "title", "t"), content("body:A", "body", ""), content("comment:c1", "comment", "c1", "2026-12-01T03:00:10Z"),
      content("comment:c2", "comment", "c2", "2026-12-01T03:00:20Z"), content("comment:c3", "comment", "c3", "2026-12-01T03:00:30Z"),
    ]);
    expect(page.get("A")!.translateNow).toEqual({ count: 4 }); // body rỗng không tính
    jobs.enqueue({ projectId: "p", issueId: "A", contentIds: ["comment:c1"], reason: "new_comment", occurredAt: T });
    expect(page.get("A")!.translateNow).toEqual({ count: 3 });
    jobs.requestTranslation({ projectId: "p", issueId: "A", contentIds: ["title:A", "comment:c2", "comment:c3"], occurredAt: T });
    expect(page.get("A")!.translateNow).toEqual({ count: 0 });
  });

  it("JSON không lộ hash, sourceHash, model, attempts", () => {
    tracking.saveIssue(issue("A"));
    tracking.upsertContents("A", [content("title:A", "title", "t")]);
    jobs.enqueue({ projectId: "p", issueId: "A", contentIds: ["title:A"], reason: "new_issue", occurredAt: T });
    const json = JSON.stringify(page.get("A"));
    for (const key of ["hash", "sourceHash", "model", "attempts"]) expect(json).not.toContain(`"${key}"`);
  });
});

describe("IssueListQuery", () => {
  it("chỉ issue đã tải nội dung, mới cập nhật trước, title Việt khi có, có giới hạn", () => {
    tracking.saveIssue(issue("A", { ghUpdatedAt: "2026-12-01T03:00:00Z" }));
    tracking.saveIssue(issue("D", { ghUpdatedAt: "2026-12-01T02:00:00Z", closed: true }));
    tracking.saveIssue(issue("E", { contentsLoaded: false, ghUpdatedAt: "2026-12-02T00:00:00Z" }));
    tracking.upsertContents("A", [content("title:A", "title", "題A")]);
    tracking.upsertContents("D", [content("title:D", "title", "題D")]);
    jobs.enqueue({ projectId: "p", issueId: "A", contentIds: ["title:A"], reason: "new_issue", occurredAt: T });
    jobs.complete(jobs.claimNext(T)!.id, [{ contentId: "title:A", issueId: "A", sourceHash: contentHash("題A"), text: "[vi] 題A", model: null, translatedAt: T }]);
    expect(list.recent()).toEqual([
      { id: "A", repo: "acme/web", number: 12, closed: false, ghUpdatedAt: "2026-12-01T03:00:00Z", titleSource: "題A", titleTranslation: { text: "[vi] 題A", stale: false }, unread: false, lastTranslatedAt: null },
      { id: "D", repo: "acme/web", number: 12, closed: true, ghUpdatedAt: "2026-12-01T02:00:00Z", titleSource: "題D", titleTranslation: null, unread: false, lastTranslatedAt: null },
    ]);
    expect(list.recent(1).map((r) => r.id)).toEqual(["A"]);
  });
});

describe("023 AC-4 thẻ issue không đổi Inbox và trang issue", () => {
  it("issue chỉ có mốc có thẻ: recent() không có, get() không url/repo/number, contents rỗng", () => {
    tracking.saveIssue(issue("E", { contentsLoaded: false, repo: null, number: null, url: null, assignees: null }));
    tracking.saveIssueCard({ issueId: "E", repo: "acme/web", number: 5, url: "https://ghes.example/acme/web/issues/5", title: "古い課題E", ghUpdatedAt: T });
    expect(list.recent().map((r) => r.id)).toEqual([]);
    const page_ = page.get("E")!;
    expect(page_.issue.contentsLoaded).toBe(false);
    expect(page_.contents).toEqual([]);
    expect(page_.issue).toMatchObject({ repo: null, number: null, url: null });
  });
});
