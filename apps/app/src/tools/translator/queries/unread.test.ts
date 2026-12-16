import { beforeEach, describe, expect, it } from "vitest";
import { contentHash, mentionsOf, type Content } from "../contexts/tracking/domain/content.ts";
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
const title = (id: string, text: string): Content => ({ id: `title:${id}`, kind: "title", ghId: null, author: null, text, hash: contentHash(text), ghCreatedAt: null, ghUpdatedAt: T, mentions: [] });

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
      id: "C", repo: "acme/web", number: 12, titleSource: "title C", titleTranslation: null, projectTitle: "Fake Project", at: at(2), reasons: null,
    });
  });

  it("at = unreadSince khi đánh dấu chưa đọc tay (chưa từng có bản dịch mới)", () => {
    tracking.saveIssue(issue("A"));
    tracking.saveReadMark(V, "A", { readUpTo: null, unreadSince: at(5), assignedAt: null });
    expect(unread.get({ viewer: V, scope: ALL }).items[0]?.at).toBe(at(5));
  });

  it("không đổi read state khi gọi nhiều lần", () => {
    tracking.saveIssue(issue("A"));
    tracking.setLastTranslatedAt("A", T);
    unread.get({ viewer: V, scope: ALL });
    unread.get({ viewer: V, scope: ALL });
    expect(tracking.listUnread(V)).toHaveLength(1);
    expect(tracking.getReadMark(V, "A")).toEqual({ readUpTo: null, unreadSince: null, assignedAt: null });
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
    expect(tracking.getReadMark(M, "I_A")).toEqual({ readUpTo: null, unreadSince: null, assignedAt: null });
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

describe("105 AC-10 chuông và Đánh dấu tất cả lọc theo liên quan", () => {
  const P1 = "org:fake/1";
  const P2 = "org:fake/2";
  const comment = (issueId: string, n: number, author: string, text: string, min: number): Content => ({
    id: `comment:${issueId}${n}`, kind: "comment", ghId: `${issueId}${n}`, author, text, hash: contentHash(text), ghCreatedAt: at(min), ghUpdatedAt: at(min), mentions: mentionsOf("comment", text),
  });
  const ids = (v: { items: readonly { id: string }[] }) => v.items.map((i) => i.id).sort();
  beforeEach(() => {
    tracking.ensureProject({ id: P1, owner: "fake", ownerType: "org", number: 1 });
    tracking.ensureProject({ id: P2, owner: "fake", ownerType: "org", number: 2 });
    const seed = (id: string, min: number, over: object, contents: Content[] = []) => {
      tracking.saveIssue(issue(id, { projectId: P1, ...over }));
      tracking.saveProjectIssue({ projectId: P1, issueId: id, closed: false, onBoard: true });
      tracking.upsertContents(id, [title(id, `title ${id}`), ...contents]);
      tracking.setLastTranslatedAt(id, at(min));
    };
    seed("I_A", 1, { assignees: ["Fake-User"] });
    seed("I_B", 2, {});
    seed("I_C", 3, {}, [comment("I_C", 1, "dn", "@fake-user 確認お願いします", 3)]);
    seed("I_D", 4, {}, [comment("I_D", 1, "fake-user", "対応します。", 4)]);
    seed("I_E", 5, {}, [comment("I_E", 1, "tanaka", "`@fake-user` を参照", 5)]);
  });

  it("relevantTo null → như 104 (5); relevantTo → chỉ I_A, I_C, I_D; asOf = max(giờ, unreadAt)", () => {
    expect(unread.get({ viewer: V, scope: ALL }).count).toBe(5);
    expect(unread.get({ viewer: V, scope: ALL, relevantTo: null }).count).toBe(5);
    const view = unread.get({ viewer: V, scope: ALL, relevantTo: "fake-user" });
    expect(view.count).toBe(3);
    expect(view.items.map((i) => i.id)).toEqual(["I_D", "I_C", "I_A"]);
    expect(view.asOf).toBe("2026-12-01T09:00:00.000Z");
    // Đồng hồ lùi: asOf = unreadAt mới nhất của các issue đang đếm (I_D), không phải I_E (không đếm).
    clock.set(at(0));
    expect(unread.get({ viewer: V, scope: ALL, relevantTo: "Fake-User" }).asOf).toBe(at(4));
    // assignedAt muộn hơn giờ Clock cũng đẩy asOf.
    tracking.saveReadMark(V, "I_A", { readUpTo: null, unreadSince: null, assignedAt: at(9) });
    const after = unread.get({ viewer: V, scope: ALL, relevantTo: "fake-user" });
    expect(after.asOf).toBe(at(9));
    expect(after.items[0]).toMatchObject({ id: "I_A", at: at(9) });
  });

  it("tập quan sát thắng issue.assignees; vắng tập thì dùng issue.assignees", () => {
    tracking.saveAssigneeSet("I_A", { logins: ["dn-github"], total: 1 }, T);
    expect(ids(unread.get({ viewer: V, scope: ALL, relevantTo: "fake-user" }))).toEqual(["I_C", "I_D"]);
    tracking.saveAssigneeSet("I_B", { logins: ["FAKE-USER"], total: 1 }, T);
    expect(ids(unread.get({ viewer: V, scope: ALL, relevantTo: "fake-user" }))).toEqual(["I_B", "I_C", "I_D"]);
  });

  it("MarkAllRead(relevantTo) chỉ đánh dấu issue liên quan; relevantTo null như 103", () => {
    const markAll = new MarkAllRead({ repository: tracking, unitOfWork: new SqliteUnitOfWork(db) });
    const { asOf } = unread.get({ viewer: V, scope: ALL, relevantTo: "fake-user" });
    expect(markAll.run(V, asOf, ALL, "fake-user")).toEqual({ marked: 3 });
    expect(tracking.listUnread(V).map((u) => u.issue.id).sort()).toEqual(["I_B", "I_E"]);
    expect(unread.get({ viewer: V, scope: ALL, relevantTo: "fake-user" }).count).toBe(0);
    expect(markAll.run(V, asOf, ALL)).toEqual({ marked: 2 });
  });

  it("phạm vi only: issue liên quan ngoài phạm vi không đếm, không đánh dấu", () => {
    const only2 = { kind: "only" as const, projectIds: new Set([P2]) };
    tracking.saveProjectIssue({ projectId: P2, issueId: "I_C", closed: false, onBoard: true });
    tracking.saveProjectIssue({ projectId: P2, issueId: "I_B", closed: false, onBoard: true });
    expect(ids(unread.get({ viewer: V, scope: only2, relevantTo: "fake-user" }))).toEqual(["I_C"]);
    const markAll = new MarkAllRead({ repository: tracking, unitOfWork: new SqliteUnitOfWork(db) });
    expect(markAll.run(V, "2026-12-01T09:00:00.000Z", only2, "fake-user")).toEqual({ marked: 1 });
    expect(tracking.listUnread(V).map((u) => u.issue.id).sort()).toEqual(["I_A", "I_B", "I_D", "I_E"]);
  });

  it("AC-14 bản dịch chỉ gồm comment của chính tôi: issue đã đọc, không liên quan → liên quan (commented) và chưa đọc", () => {
    tracking.saveReadMark(V, "I_B", { readUpTo: at(2), unreadSince: null, assignedAt: null });
    expect(ids(unread.get({ viewer: V, scope: ALL, relevantTo: "fake-user" }))).not.toContain("I_B");
    tracking.upsertContents("I_B", [title("I_B", "title I_B"), comment("I_B", 1, "Fake-User", "確認しました。", 6)]);
    tracking.setLastTranslatedAt("I_B", at(6));
    const view = unread.get({ viewer: V, scope: ALL, relevantTo: "fake-user" });
    expect(ids(view)).toEqual(["I_A", "I_B", "I_C", "I_D"]);
    expect(view.items[0]).toMatchObject({ id: "I_B", at: at(6) });
  });

  it("lọc liên quan chỉ đọc siêu dữ liệu content (listRelevanceContents), không đọc text", () => {
    const calls: string[] = [];
    const spy = new Proxy(tracking, {
      get(target, prop, recv) {
        const v = Reflect.get(target, prop, recv);
        if (typeof v !== "function") return v;
        return (...args: unknown[]) => {
          calls.push(String(prop));
          return v.apply(target, args);
        };
      },
    });
    const q = new UnreadQuery({ tracking: spy, jobs, unitOfWork: new SqliteUnitOfWork(db), clock });
    q.get({ viewer: V, scope: ALL, relevantTo: "fake-user" }, 0);
    expect(calls).toContain("listRelevanceContents");
    expect(calls.filter((c) => c === "listContents" || c === "listTitles")).toEqual(["listTitles"]);
    const rel = tracking.listRelevanceContents(["I_C"]).get("I_C") ?? [];
    expect(rel.every((c) => !("text" in c))).toBe(true);
  });
});

describe("109 AC-3 chuông trả lý do liên quan", () => {
  const comment = (issueId: string, n: number, author: string, text: string, min: number): Content => ({
    id: `comment:${issueId}${n}`, kind: "comment", ghId: `${issueId}${n}`, author, text, hash: contentHash(text), ghCreatedAt: at(min), ghUpdatedAt: at(min), mentions: mentionsOf("comment", text),
  });
  const seed = (id: string, min: number, over: object, contents: Content[] = []) => {
    tracking.saveIssue(issue(id, over));
    tracking.upsertContents(id, [title(id, `title ${id}`), ...contents]);
    tracking.setLastTranslatedAt(id, at(min));
  };
  const reasonsById = (v: { items: readonly { id: string; reasons: readonly string[] | null }[] }) => Object.fromEntries(v.items.map((i) => [i.id, i.reasons]));
  beforeEach(() => {
    seed("I_A", 1, { assignees: ["Fake-User"] });
    seed("I_B", 2, {});
    seed("I_C", 3, {}, [comment("I_C", 1, "dong-nghiep", "@fake-user 確認お願いします", 3)]);
    seed("I_D", 4, {}, [comment("I_D", 1, "fake-user", "対応します。", 4)]);
    seed("I_F", 5, { assignees: ["fake-user"] }, [comment("I_F", 1, "dong-nghiep", "@fake-user レビューお願いします", 5)]);
  });

  it("đã khớp: count 4, lý do theo id (lý do chính đứng đầu); I_A liên quan nhờ issue.assignees (không có tập quan sát)", () => {
    expect(tracking.getAssigneeSets(["I_A"]).size).toBe(0);
    const view = unread.get({ viewer: V, scope: ALL, relevantTo: "fake-user" });
    expect(view.count).toBe(4);
    expect(view.items.map((i) => i.id)).toEqual(["I_F", "I_D", "I_C", "I_A"]);
    expect(reasonsById(view)).toEqual({ I_A: ["assigned"], I_C: ["mentioned"], I_D: ["commented"], I_F: ["assigned", "mentioned"] });
  });

  it("tập quan sát đổi (bỏ assign I_F) → lý do I_F còn mentioned", () => {
    tracking.saveAssigneeSet("I_F", { logins: [], total: 0 }, T);
    expect(reasonsById(unread.get({ viewer: V, scope: ALL, relevantTo: "fake-user" })).I_F).toEqual(["mentioned"]);
  });

  it("chưa khớp: count 5, mọi mục reasons null; count, thứ tự, asOf không đổi", () => {
    const view = unread.get({ viewer: V, scope: ALL, relevantTo: null });
    expect(view.count).toBe(5);
    expect(view.items.map((i) => i.id)).toEqual(["I_F", "I_D", "I_C", "I_B", "I_A"]);
    expect(view.items.every((i) => i.reasons === null)).toBe(true);
    expect(view.asOf).toBe("2026-12-01T09:00:00.000Z");
    expect(unread.get({ viewer: V, scope: ALL }).items.every((i) => i.reasons === null)).toBe(true);
  });

  it("22 issue liên quan: count 22, 20 mục đều có lý do; không đọc cột text của content", () => {
    for (let n = 0; n < 17; n++) seed(`I_X${n}`, 10 + n, { assignees: ["fake-user"] });
    seed("I_Y", 40, {}, [comment("I_Y", 1, "Fake-User", "了解", 40)]);
    const calls: string[] = [];
    const spy = new Proxy(tracking, {
      get(target, prop, recv) {
        const v = Reflect.get(target, prop, recv);
        if (typeof v !== "function") return v;
        return (...args: unknown[]) => {
          calls.push(String(prop));
          return v.apply(target, args);
        };
      },
    });
    const view = new UnreadQuery({ tracking: spy, jobs, unitOfWork: new SqliteUnitOfWork(db), clock }).get({ viewer: V, scope: ALL, relevantTo: "fake-user" });
    expect(view.count).toBe(22);
    expect(view.items).toHaveLength(20);
    expect(view.items.every((i) => i.reasons !== null && i.reasons.length > 0)).toBe(true);
    expect(view.items[0]).toMatchObject({ id: "I_Y", reasons: ["commented"] });
    expect(calls).not.toContain("listContents");
    expect(calls.filter((c) => c === "listRelevanceContents").length).toBeGreaterThan(0);
  });
});

describe("106 AC-5 chuông và Đánh dấu tất cả theo bản ghi Quan tâm tay", () => {
  const V2 = "user:2";
  const comment = (issueId: string, author: string, text: string, min: number): Content => ({
    id: `comment:${issueId}1`, kind: "comment", ghId: `${issueId}1`, author, text, hash: contentHash(text), ghCreatedAt: at(min), ghUpdatedAt: at(min), mentions: mentionsOf("comment", text),
  });
  const ids = (v: { items: readonly { id: string }[] }) => v.items.map((i) => i.id).sort();
  beforeEach(() => {
    const seed = (id: string, min: number, over: object, contents: Content[] = []) => {
      tracking.saveIssue(issue(id, over));
      tracking.upsertContents(id, [title(id, `title ${id}`), ...contents]);
      tracking.setLastTranslatedAt(id, at(min));
    };
    seed("I_A", 1, { assignees: ["fake-user"] });
    seed("I_B", 2, {});
    seed("I_C", 3, {}, [comment("I_C", "dong-nghiep", "@fake-user 確認お願いします", 3)]);
    tracking.saveManualInterest(V, "I_B", { state: "on", at: at(10) });
    tracking.saveManualInterest(V, "I_C", { state: "off", at: at(10) });
  });

  it("v1 → I_A, I_B (interested); I_C gỡ; v2 không bị bản ghi của v1 ảnh hưởng", () => {
    const v1 = unread.get({ viewer: V, scope: ALL, relevantTo: "fake-user" });
    expect(ids(v1)).toEqual(["I_A", "I_B"]);
    expect(v1.count).toBe(2);
    expect(v1.items.find((i) => i.id === "I_B")?.reasons).toEqual(["interested"]);
    expect(unread.get({ viewer: V2, scope: ALL, relevantTo: "dn-github" }).count).toBe(0);
  });

  it("MarkAllRead(v1) chỉ đánh dấu I_A, I_B; I_C vẫn chưa đọc; relevantTo null như 105 (không đọc bản ghi tay)", () => {
    const markAll = new MarkAllRead({ repository: tracking, unitOfWork: new SqliteUnitOfWork(db) });
    const { asOf } = unread.get({ viewer: V, scope: ALL, relevantTo: "fake-user" });
    expect(markAll.run(V, asOf, ALL, "fake-user")).toEqual({ marked: 2 });
    expect(tracking.listUnread(V).map((u) => u.issue.id)).toEqual(["I_C"]);
    expect(unread.get({ viewer: V2, scope: ALL, relevantTo: null }).count).toBe(3);
    const calls: string[] = [];
    const spy = new Proxy(tracking, {
      get(target, prop, recv) {
        const v = Reflect.get(target, prop, recv);
        if (typeof v !== "function") return v;
        return (...args: unknown[]) => {
          calls.push(String(prop));
          return v.apply(target, args);
        };
      },
    });
    expect(new UnreadQuery({ tracking: spy, jobs, unitOfWork: new SqliteUnitOfWork(db), clock }).get({ viewer: V, scope: ALL, relevantTo: null }).count).toBe(1);
    expect(calls).not.toContain("getManualInterests");
  });
});
