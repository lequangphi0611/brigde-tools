import { beforeEach, describe, expect, it } from "vitest";
import { contentHash, type Content } from "../contexts/tracking/domain/content.ts";
import { SqliteTrackingRepository } from "../contexts/tracking/infrastructure/sqlite-tracking-repository.ts";
import { SqliteTranslationJobRepository } from "../contexts/translation/infrastructure/sqlite-translation-job-repository.ts";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { IssueListQuery } from "./issue-list.ts";
import { IssuePageQuery } from "./issue-page.ts";
import { UnreadQuery } from "./unread.ts";
import { ViewingProjectQuery } from "./viewing-project.ts";
import { MarkAllRead, MarkIssueRead } from "../contexts/tracking/application/mark-read.ts";
import { MarkUnreadOnTranslationReady } from "../contexts/tracking/application/mark-unread-on-translation-ready.ts";
import type { TranslationReady } from "../shared/events/translation-events.ts";

const T = "2026-12-01T03:00:00.000Z";
const V = "user:1";
const ALL = { kind: "all" } as const;
const at = (min: number) => new Date(Date.parse(T) + min * 60_000).toISOString();
const issue = (id: string, over = {}) => ({
  id, projectId: "p", ghUpdatedAt: T, closed: false, contentsLoaded: true, repo: "acme/web", number: 12, url: `https://ghes.example/${id}`, assignees: [], ...over,
});
const title = (id: string, text: string): Content => ({ id: `title:${id}`, kind: "title", ghId: null, author: null, text, hash: contentHash(text), ghCreatedAt: null, ghUpdatedAt: T });

let tracking: SqliteTrackingRepository;
let jobs: SqliteTranslationJobRepository;
let unread: UnreadQuery;
let list: IssueListQuery;
let page: IssuePageQuery;
let clock: ControllableClock;
let viewing: ViewingProjectQuery;
let db: ReturnType<typeof openAppStorage>;
beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  tracking = new SqliteTrackingRepository(db);
  jobs = new SqliteTranslationJobRepository(db);
  clock = new ControllableClock();
  clock.set("2026-12-01T09:00:00.000Z");
  const deps = { tracking, jobs, pause: { isPaused: () => false, setPaused: () => {} }, unitOfWork: new SqliteUnitOfWork(db), clock };
  unread = new UnreadQuery(deps);
  list = new IssueListQuery(deps);
  page = new IssuePageQuery(deps);
  viewing = new ViewingProjectQuery(deps);
  tracking.ensureProject({ id: "p", owner: "o", ownerType: "org", number: 1 });
  tracking.setProjectTitle("p", "Fake Project");
});

describe("UnreadQuery (006b)", () => {
  it("rỗng: count 0, items [], asOf = giờ Clock", () => {
    expect(unread.get({ viewer: V, scope: ALL })).toEqual({ count: 0, items: [], asOf: "2026-12-01T09:00:00.000Z" });
  });

  it("count đủ, items giới hạn theo limit, mới nhất trước, có tên project; chưa dịch thì titleTranslation null", () => {
    for (const [i, id] of ["A", "B", "C"].entries()) {
      tracking.saveIssue(issue(id));
      tracking.upsertContents(id, [title(id, `title ${id}`)]);
      tracking.setLastTranslatedAt(id, at(i));
    }
    tracking.saveIssue(issue("R")); // đã đọc: không hiện
    const view = unread.get({ viewer: V, scope: ALL }, 2);
    expect(view.count).toBe(3);
    expect(view.items.map((i) => i.id)).toEqual(["C", "B"]);
    expect(view.items[0]).toEqual({
      id: "C", repo: "acme/web", number: 12, titleSource: "title C", titleTranslation: null, projectTitle: "Fake Project", at: at(2),
    });
  });

  it("at = unreadSince khi đánh dấu chưa đọc tay (chưa từng có bản dịch mới)", () => {
    tracking.saveIssue(issue("A"));
    tracking.saveReadMark(V, "A", { readUpTo: null, unreadSince: at(5) });
    expect(unread.get({ viewer: V, scope: ALL }).items[0]?.at).toBe(at(5));
  });

  it("không đổi read state khi gọi nhiều lần", () => {
    tracking.saveIssue(issue("A"));
    tracking.setLastTranslatedAt("A", T);
    unread.get({ viewer: V, scope: ALL });
    unread.get({ viewer: V, scope: ALL });
    expect(tracking.listUnread(V)).toHaveLength(1);
    expect(tracking.getReadMark(V, "A")).toEqual({ readUpTo: null, unreadSince: null });
  });
});

describe("IssueListQuery / IssuePageQuery mở rộng read state (006b)", () => {
  it("dòng danh sách có unread + lastTranslatedAt; trang issue có read", () => {
    tracking.saveIssue(issue("A"));
    tracking.saveIssue(issue("B", { ghUpdatedAt: at(-10) }));
    for (const id of ["A", "B"]) tracking.saveProjectIssue({ projectId: "p", issueId: id, closed: false, onBoard: true });
    tracking.setLastTranslatedAt("A", at(1));
    const rows = list.list({ viewer: V, scope: { kind: "all" } }).issues;
    expect(rows.map((r) => [r.id, r.unread, r.lastTranslatedAt])).toEqual([["A", true, at(1)], ["B", false, null]]);
    expect(page.get("A", { kind: "all" }, V)?.read).toEqual({ unread: true, lastTranslatedAt: at(1) });
    expect(page.get("B", { kind: "all" }, V)?.read).toEqual({ unread: false, lastTranslatedAt: null });
  });
});

describe("103 AC-5 Read model theo người và phạm vi", () => {
  const P1 = "org:fake/1";
  const P2 = "org:fake/2";
  const A = "user:1"; // admin (all)
  const M = "user:3"; // member (only org:fake/2)
  const only = (...ids: string[]) => ({ kind: "only" as const, projectIds: new Set(ids) });
  const M_SCOPE = only(P2);
  const board = (project: string, issueId: string, onBoard = true) => tracking.saveProjectIssue({ projectId: project, issueId, closed: false, onBoard });
  const ids = (v: { items: readonly { id: string }[] }) => v.items.map((i) => i.id).sort();
  beforeEach(() => {
    tracking.ensureProject({ id: P1, owner: "fake", ownerType: "org", number: 1 });
    tracking.setProjectTitle(P1, "Fake Project");
    tracking.ensureProject({ id: P2, owner: "fake", ownerType: "org", number: 2 });
    tracking.setProjectTitle(P2, "Bảng thứ hai");
    tracking.saveIssue(issue("I_A", { projectId: P1 }));
    tracking.saveIssue(issue("I_Y", { projectId: P2, number: 20 }));
    tracking.saveIssue(issue("I_B", { projectId: P1, number: 30 }));
    board(P1, "I_A");
    board(P2, "I_Y");
    board(P1, "I_B");
    board(P2, "I_B");
    for (const [i, id] of ["I_A", "I_Y", "I_B"].entries()) {
      tracking.upsertContents(id, [title(id, `title ${id}`)]);
      tracking.setLastTranslatedAt(id, at(i + 1));
    }
  });

  it("chuông theo người + phạm vi; tên project của member là board trong phạm vi; danh sách, trang, project đang xem theo người", () => {
    expect(unread.get({ viewer: A, scope: ALL }).count).toBe(3);
    const m = unread.get({ viewer: M, scope: M_SCOPE });
    expect(m.count).toBe(2);
    expect(ids(m)).toEqual(["I_B", "I_Y"]);
    expect(m.items.find((i) => i.id === "I_B")?.projectTitle).toBe("Bảng thứ hai");
    expect(unread.get({ viewer: A, scope: ALL }).items.find((i) => i.id === "I_B")?.projectTitle).toBe("Fake Project");
    const rows = list.list({ viewer: M, scope: M_SCOPE }).issues;
    expect(rows.find((r) => r.id === "I_Y")).toMatchObject({ unread: true, lastTranslatedAt: at(2) });
    expect(page.get("I_Y", M_SCOPE, M)?.read).toEqual({ unread: true, lastTranslatedAt: at(2) });
    expect(viewing.get({ viewer: M, scope: M_SCOPE }).projects.map((p) => [p.title, p.unreadCount])).toEqual([["Bảng thứ hai", 2]]);
  });

  it("đọc của member không đổi của admin; đánh dấu tất cả chỉ trong phạm vi", () => {
    const deps = { repository: tracking, unitOfWork: new SqliteUnitOfWork(db), clock };
    expect(new MarkIssueRead(deps).run(M, "I_Y", at(2), M_SCOPE)).toEqual({ kind: "ok", unread: false });
    expect(unread.get({ viewer: A, scope: ALL }).count).toBe(3);
    expect(page.get("I_Y", ALL, A)?.read.unread).toBe(true);
    const p2 = viewing.get({ viewer: A, scope: ALL }).projects.find((p) => p.title === "Bảng thứ hai")!;
    expect(p2.unreadCount).toBe(2);
    expect(list.list({ viewer: A, scope: ALL, project: p2.seq }).issues.find((r) => r.id === "I_Y")?.unread).toBe(true);
    expect(unread.get({ viewer: M, scope: M_SCOPE }).count).toBe(1);
    const asOf = unread.get({ viewer: M, scope: M_SCOPE }).asOf;
    expect(new MarkAllRead(deps).run(M, asOf, M_SCOPE)).toEqual({ marked: 1 });
    expect(tracking.getReadMark(M, "I_A")).toEqual({ readUpTo: null, unreadSince: null });
    expect(tracking.getReadMark(M, "I_B").readUpTo).not.toBeNull();
    expect(unread.get({ viewer: M, scope: M_SCOPE }).count).toBe(0);
    expect(unread.get({ viewer: A, scope: ALL }).count).toBe(3);
  });

  it("member không có board xem được → chuông rỗng", () => {
    expect(unread.get({ viewer: M, scope: only() })).toEqual({ count: 0, items: [], asOf: "2026-12-01T09:00:00.000Z" });
    expect(unread.get({ viewer: M, scope: only("org:fake/9") })).toMatchObject({ count: 0, items: [] });
  });

  it("issue đã rời mọi board: vẫn đếm với admin (006b), không đếm với member", () => {
    board(P2, "I_Y", false);
    expect(ids(unread.get({ viewer: A, scope: ALL }))).toEqual(["I_A", "I_B", "I_Y"]);
    expect(ids(unread.get({ viewer: M, scope: M_SCOPE }))).toEqual(["I_B"]);
    tracking.removeProject(P2, T);
    expect(unread.get({ viewer: M, scope: M_SCOPE }).count).toBe(0);
  });
});

describe("006b AC-A5 với read state theo người (103): đọc rồi dịch lại cùng thời điểm (đồng hồ đứng yên)", () => {
  const ready = (reason: "new_comment" | "requested"): TranslationReady => ({
    type: "TranslationReady", projectId: "p", issueId: "B", contents: [{ contentId: "title:B", reason }], occurredAt: T,
  });
  it("bản dịch \"Dịch ngay\" xong lúc T sau khi đã đọc bản dịch lúc T → chưa đọc; đọc tới mốc đang hiển thị thì hết", () => {
    clock.set(T);
    const deps = { repository: tracking, unitOfWork: new SqliteUnitOfWork(db), clock };
    const handler = new MarkUnreadOnTranslationReady(tracking);
    tracking.saveIssue(issue("B"));
    tracking.saveProjectIssue({ projectId: "p", issueId: "B", closed: false, onBoard: true });
    tracking.upsertContents("B", [title("B", "古い課題")]);
    handler.handle(ready("new_comment"));
    // Mở trang issue: UI gửi upTo = lastTranslatedAt đang hiển thị.
    const shown = page.get("B", ALL, V)!.read;
    expect(shown.unread).toBe(true);
    expect(new MarkIssueRead(deps).run(V, "B", shown.lastTranslatedAt, ALL)).toEqual({ kind: "ok", unread: false });
    expect(unread.get({ viewer: V, scope: ALL }).count).toBe(0);

    handler.handle(ready("requested"));
    const bell = unread.get({ viewer: V, scope: ALL });
    expect(bell.count).toBe(1);
    expect(bell.items.map((i) => i.id)).toEqual(["B"]);
    const again = page.get("B", ALL, V)!.read;
    expect(again.unread).toBe(true);
    expect(Date.parse(again.lastTranslatedAt!)).toBeGreaterThan(Date.parse(shown.lastTranslatedAt!));
    expect(list.list({ viewer: V, scope: ALL }).issues.find((r) => r.id === "B")).toMatchObject({ unread: true, lastTranslatedAt: again.lastTranslatedAt });

    // "Đánh dấu tất cả" với asOf của chuông vừa tải xoá được bản dịch đó dù đồng hồ vẫn ở T.
    expect(Date.parse(bell.asOf)).toBeGreaterThanOrEqual(Date.parse(again.lastTranslatedAt!));
    expect(new MarkAllRead(deps).run(V, bell.asOf, ALL)).toEqual({ marked: 1 });
    expect(unread.get({ viewer: V, scope: ALL }).count).toBe(0);

    // Đọc từ trang bằng mốc đang hiển thị cũng xoá được.
    handler.handle(ready("requested"));
    const third = page.get("B", ALL, V)!.read;
    expect(third.unread).toBe(true);
    expect(new MarkIssueRead(deps).run(V, "B", third.lastTranslatedAt, ALL)).toEqual({ kind: "ok", unread: false });
    expect(unread.get({ viewer: V, scope: ALL }).count).toBe(0);
  });
});
