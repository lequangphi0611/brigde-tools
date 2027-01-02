import { beforeEach, describe, expect, it } from "vitest";
import { SqliteTrackingRepository } from "../contexts/tracking/infrastructure/sqlite-tracking-repository.ts";
import { contentHash, type Content } from "../contexts/tracking/domain/content.ts";
import { SqliteTranslationJobRepository } from "../contexts/translation/infrastructure/sqlite-translation-job-repository.ts";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { SqliteSettingStore } from "../../../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { SettingQueuePauseStore } from "../contexts/translation/infrastructure/setting-queue-pause-store.ts";
import { IssueListQuery } from "./issue-list.ts";
import { IssuePageQuery } from "./issue-page.ts";

const T = "2026-12-01T03:00:00.000Z";
const issue = (id: string, over = {}) => ({
  id, projectId: "p", ghUpdatedAt: T, closed: false, contentsLoaded: true, repo: "acme/web", number: 12, url: `https://ghes.example/${id}`, assignees: [], ...over,
});
const content = (id: string, kind: Content["kind"], text: string, createdAt: string | null = null): Content => ({
  id, kind, ghId: kind === "comment" ? id : null, author: kind === "comment" ? "tanaka" : null, text, hash: contentHash(text), ghCreatedAt: createdAt, ghUpdatedAt: T, mentions: [],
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
    expect(page.get("A", { kind: "all" }, "local")!.contents.map((c) => c.id)).toEqual(["title:A", "body:A", "comment:c2a", "comment:c2b", "comment:c3"]);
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
    const view = page.get("A", { kind: "all" }, "local")!;
    expect(view.contents[0]).toMatchObject({ translation: { text: "[vi] t", stale: false }, job: null });
    expect(view.contents[1]).toMatchObject({ translation: { text: "[vi] cu", stale: true }, job: null });
    expect(page.get("B", { kind: "all" }, "local")!.contents[0]).toMatchObject({ translation: null, job: { state: "queued" } });
  });

  it("018: notScannedSince là lúc board quét issue lần cuối bị tạm dừng; còn board đang quét, hoặc đã rời board thì null", () => {
    tracking.ensureProject({ id: "q", owner: "o", ownerType: "org", number: 2 });
    tracking.saveIssue(issue("A"));
    const since = () => page.get("A", { kind: "all" }, "local")!.issue.notScannedSince;
    const pauseBoard = (id: string, pausedAt: string) => tracking.saveBoardScan(id, { state: "paused", pausedAt, pausedBy: 7, resumedAt: null });
    expect(since()).toBeNull();
    for (const projectId of ["p", "q"]) tracking.saveProjectIssue({ projectId, issueId: "A", closed: false, onBoard: true });
    pauseBoard("p", "2026-12-03T00:00:00.000Z");
    expect(since()).toBeNull();
    pauseBoard("q", "2026-12-02T00:00:00.000Z");
    expect(since()).toBe("2026-12-03T00:00:00.000Z");
    tracking.saveProjectIssue({ projectId: "p", issueId: "A", closed: false, onBoard: false });
    expect(since()).toBe("2026-12-02T00:00:00.000Z");
    expect(page.get("A", { kind: "only", projectIds: new Set(["q"]) }, "local")!.issue.notScannedSince).toBe("2026-12-02T00:00:00.000Z");
  });

  it("id không có -> undefined; issue chỉ có mốc -> contentsLoaded false, contents rỗng", () => {
    expect(page.get("zzz", { kind: "all" }, "local")).toBeUndefined();
    tracking.saveIssue(issue("M", { contentsLoaded: false, repo: null, number: null, url: null }));
    expect(page.get("M", { kind: "all" }, "local")).toEqual({
      issue: { id: "M", projectId: "p", repo: null, number: null, url: null, closed: false, contentsLoaded: false, ghUpdatedAt: T, listening: true, notScannedSince: null, contentsCleanedAt: null },
      contents: [],
      translateNow: { count: 0, requesterKeyProblem: null },
      read: { unread: false, lastTranslatedAt: null },
      queue: { paused: false, waiting: false },
      interest: null,
    });
  });

  it("006b listening theo issue; queue.paused theo cờ; queue.waiting theo job queued của issue", () => {
    tracking.saveIssue(issue("A"));
    tracking.saveIssue(issue("B"));
    tracking.upsertContents("A", [content("title:A", "title", "t")]);
    tracking.upsertContents("B", [content("title:B", "title", "t")]);
    jobs.enqueue({ projectId: "p", issueId: "B", contentIds: ["title:B"], reason: "new_issue", occurredAt: T });
    expect(page.get("A", { kind: "all" }, "local")).toMatchObject({ issue: { listening: true }, queue: { paused: false, waiting: false } });
    tracking.setListening("A", false);
    pause.setPaused(true);
    expect(page.get("A", { kind: "all" }, "local")).toMatchObject({ issue: { listening: false }, queue: { paused: true, waiting: false } });
    expect(page.get("B", { kind: "all" }, "local")).toMatchObject({ issue: { listening: true }, queue: { paused: true, waiting: true } });
    jobs.claimNext(T);
    expect(page.get("B", { kind: "all" }, "local")!.queue.waiting).toBe(false); // đang chạy không phải đang chờ
  });

  it("011 translateNow.count: theo translateNowSelection (chưa dịch, cũ, lỗi tính; rỗng, đang chờ, hiện hành không)", () => {
    tracking.saveIssue(issue("A"));
    tracking.upsertContents("A", [
      content("title:A", "title", "t"), content("body:A", "body", ""), content("comment:c1", "comment", "c1", "2026-12-01T03:00:10Z"),
      content("comment:c2", "comment", "c2", "2026-12-01T03:00:20Z"), content("comment:c3", "comment", "c3", "2026-12-01T03:00:30Z"),
    ]);
    expect(page.get("A", { kind: "all" }, "local")!.translateNow).toEqual({ count: 4, requesterKeyProblem: null }); // body rỗng không tính
    jobs.enqueue({ projectId: "p", issueId: "A", contentIds: ["comment:c1"], reason: "new_comment", occurredAt: T });
    expect(page.get("A", { kind: "all" }, "local")!.translateNow).toEqual({ count: 3, requesterKeyProblem: null });
    jobs.requestTranslation({ projectId: "p", issueId: "A", contentIds: ["title:A", "comment:c2", "comment:c3"], occurredAt: T, requester: { userId: 1, keyRule: "app" } });
    expect(page.get("A", { kind: "all" }, "local")!.translateNow).toEqual({ count: 0, requesterKeyProblem: null });
  });

  it("JSON không lộ hash, sourceHash, model, attempts", () => {
    tracking.saveIssue(issue("A"));
    tracking.upsertContents("A", [content("title:A", "title", "t")]);
    jobs.enqueue({ projectId: "p", issueId: "A", contentIds: ["title:A"], reason: "new_issue", occurredAt: T });
    const json = JSON.stringify(page.get("A", { kind: "all" }, "local"));
    for (const key of ["hash", "sourceHash", "model", "attempts"]) expect(json).not.toContain(`"${key}"`);
  });
});

describe("023 AC-4 thẻ issue không đổi Inbox và trang issue", () => {
  it("issue chỉ có mốc có thẻ: danh sách không có, get() không url/repo/number, contents rỗng", () => {
    tracking.saveIssue(issue("E", { contentsLoaded: false, repo: null, number: null, url: null, assignees: null }));
    tracking.saveIssueCard({ issueId: "E", repo: "acme/web", number: 5, url: "https://ghes.example/acme/web/issues/5", title: "古い課題E", ghUpdatedAt: T });
    expect(list.list({ viewer: "local", scope: { kind: "all" }, state: "all" }).issues.map((r) => r.id)).toEqual([]);
    const page_ = page.get("E", { kind: "all" }, "local")!;
    expect(page_.issue.contentsLoaded).toBe(false);
    expect(page_.contents).toEqual([]);
    expect(page_.issue).toMatchObject({ repo: null, number: null, url: null });
  });
});

describe("031 AC-5 IssuePageQuery theo phạm vi", () => {
  const only = (...ids: string[]) => ({ kind: "only" as const, projectIds: new Set(ids) });
  const board = (project: string, issueId: string, onBoard = true) => tracking.saveProjectIssue({ projectId: project, issueId, closed: false, onBoard });
  beforeEach(() => {
    tracking.ensureProject({ id: "q", owner: "o", ownerType: "org", number: 2 });
    for (const id of ["IA", "IY", "IB"]) tracking.saveIssue(issue(id, { projectId: id === "IY" ? "q" : "p" }));
    board("p", "IA");
    board("q", "IY");
    board("p", "IB");
    board("q", "IB");
    tracking.setLastTranslatedAt("IY", T);
  });
  it("trong phạm vi: read của chính người xem (103), projectId là board trong phạm vi; ngoài phạm vi: undefined", () => {
    const y = page.get("IY", only("q"), "local")!;
    expect(y.read).toEqual({ unread: true, lastTranslatedAt: T });
    expect(y.issue.projectId).toBe("q");
    expect(page.get("IA", only("q"), "local")).toBeUndefined();
    expect(page.get("IB", only("q"), "local")!.issue.projectId).toBe("q");
  });
  it("issue rời board hoặc board bị bỏ → undefined với member, admin vẫn thấy", () => {
    board("q", "IY", false);
    expect(page.get("IY", only("q"), "local")).toBeUndefined();
    expect(page.get("IY", { kind: "all" }, "local")).toBeDefined();
    board("q", "IB", true);
    tracking.removeProject("q", T);
    expect(page.get("IB", only("q"), "local")).toBeUndefined();
  });
});

describe("106 AC-6 IssuePageQuery: interest theo người xem", () => {
  const V = "user:1";
  const LATER = "2026-12-01T04:00:00.000Z";
  const mentionC: Content = { ...content("comment:c1", "comment", "@fake-user 確認お願いします", "2026-12-01T01:00:00Z"), author: "dong-nghiep", mentions: ["fake-user"] };
  beforeEach(() => {
    tracking.saveIssue(issue("I_A", { assignees: ["fake-user"] }));
    tracking.upsertContents("I_A", [content("title:I_A", "title", "t")]);
    tracking.saveIssue(issue("I_C"));
    tracking.upsertContents("I_C", [content("title:I_C", "title", "t"), mentionC]);
    tracking.saveIssue(issue("M", { contentsLoaded: false }));
  });

  it("chưa khớp (relevantTo null/vắng) → interest null", () => {
    expect(page.get("I_A", { kind: "all" }, V)!.interest).toBeNull();
    expect(page.get("I_A", { kind: "all" }, V, null)!.interest).toBeNull();
    expect(page.getInterest("I_A", { kind: "all" }, V, null)).toEqual({ interest: null });
  });

  it("I_A đang assign, không bản ghi → off, reasons [assigned]", () => {
    expect(page.get("I_A", { kind: "all" }, V, "fake-user")!.interest).toEqual({ on: false, reasons: ["assigned"] });
  });

  it("I_C mention → on, [mentioned]; Bỏ quan tâm mới hơn → off, []; Quan tâm tay → on, [mentioned, interested]", () => {
    expect(page.get("I_C", { kind: "all" }, V, "Fake-User")!.interest).toEqual({ on: true, reasons: ["mentioned"] });
    tracking.saveManualInterest(V, "I_C", { state: "off", at: LATER });
    expect(page.get("I_C", { kind: "all" }, V, "fake-user")!.interest).toEqual({ on: false, reasons: [] });
    expect(page.get("I_C", { kind: "all" }, "user:2", "fake-user")!.interest).toEqual({ on: true, reasons: ["mentioned"] });
    tracking.saveManualInterest(V, "I_C", { state: "on", at: LATER });
    expect(page.getInterest("I_C", { kind: "all" }, V, "fake-user")).toEqual({ interest: { on: true, reasons: ["mentioned", "interested"] } });
  });

  it("issue chỉ có mốc → interest null; không có hoặc ngoài phạm vi → undefined", () => {
    expect(page.get("M", { kind: "all" }, V, "fake-user")!.interest).toBeNull();
    expect(page.getInterest("M", { kind: "all" }, V, "fake-user")).toEqual({ interest: null });
    expect(page.getInterest("zzz", { kind: "all" }, V, "fake-user")).toBeUndefined();
    expect(page.getInterest("I_A", { kind: "only", projectIds: new Set(["khac"]) }, V, "fake-user")).toBeUndefined();
  });
});

describe("116 AC-19 translateNow.requesterKeyProblem", () => {
  const MEM = { userId: 7, keyRule: "requester" } as const;
  /** Job của A do mem (id 7) yêu cầu, chạy rồi failed với mã cho trước. */
  const failWith = (lastError: "key_rejected" | "rate_limited" | "key_unavailable" | "timeout") => {
    jobs.requestTranslation({ projectId: "p", issueId: "A", contentIds: ["title:A"], occurredAt: T, requester: MEM });
    const job = jobs.claimNext(T)!;
    jobs.fail(job.id, lastError, T, 0);
    return job;
  };
  beforeEach(() => {
    tracking.saveIssue(issue("A"));
    tracking.upsertContents("A", [content("title:A", "title", "t")]);
  });

  it("người xem là người yêu cầu của job failed lỗi key → { reason }; ba mã", () => {
    for (const reason of ["key_rejected", "rate_limited", "key_unavailable"] as const) {
      jobs.list().forEach((j) => jobs.drop(j.id));
      failWith(reason);
      expect(page.get("A", { kind: "all" }, "user:7", null, 7)!.translateNow).toEqual({ count: 1, requesterKeyProblem: { reason } });
    }
  });

  it("người khác, người xem không rõ, job lỗi thường, job queued (key của app chờ) → null", () => {
    failWith("key_rejected");
    expect(page.get("A", { kind: "all" }, "user:1", null, 1)!.translateNow.requesterKeyProblem).toBeNull();
    expect(page.get("A", { kind: "all" }, "local")!.translateNow.requesterKeyProblem).toBeNull();
    jobs.list().forEach((j) => jobs.drop(j.id));
    failWith("timeout");
    expect(page.get("A", { kind: "all" }, "user:7", null, 7)!.translateNow.requesterKeyProblem).toBeNull();
    jobs.list().forEach((j) => jobs.drop(j.id));
    jobs.requestTranslation({ projectId: "p", issueId: "A", contentIds: ["title:A"], occurredAt: T, requester: MEM });
    const job = jobs.claimNext(T)!;
    jobs.reschedule(job.id, { attempts: 0, nextAttemptAt: "2026-12-01T03:30:00.000Z", lastError: "key_rejected" }, T);
    expect(page.get("A", { kind: "all" }, "user:7", null, 7)!.translateNow.requesterKeyProblem).toBeNull();
  });

  it("poll mở lại job lỗi key (không còn người yêu cầu) → null; issue chỉ có mốc → null", () => {
    failWith("key_rejected");
    jobs.enqueue({ projectId: "p", issueId: "A", contentIds: ["comment:c1"], reason: "new_comment", occurredAt: T });
    expect(page.get("A", { kind: "all" }, "user:7", null, 7)!.translateNow.requesterKeyProblem).toBeNull();
    tracking.saveIssue(issue("M", { contentsLoaded: false, repo: null, number: null, url: null, assignees: null }));
    expect(page.get("M", { kind: "all" }, "user:7", null, 7)!.translateNow).toEqual({ count: 0, requesterKeyProblem: null });
  });
});
