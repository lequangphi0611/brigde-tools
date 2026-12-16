import { beforeEach, describe, expect, it } from "vitest";
import { contentHash, mentionsOf, type Content } from "../contexts/tracking/domain/content.ts";
import { SqliteTrackingRepository } from "../contexts/tracking/infrastructure/sqlite-tracking-repository.ts";
import { SqliteTranslationJobRepository } from "../contexts/translation/infrastructure/sqlite-translation-job-repository.ts";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { INBOX_LIMIT, IssueListQuery } from "./issue-list.ts";

const V = "local";
const T = "2026-12-01T03:00:00.000Z";
const P1 = "org:fake/1";
const P2 = "org:fake/2";
const P3 = "org:fake/3";

let tracking: SqliteTrackingRepository;
let jobs: SqliteTranslationJobRepository;
let query: IssueListQuery;
let db: ReturnType<typeof openAppStorage>;

beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  tracking = new SqliteTrackingRepository(db);
  jobs = new SqliteTranslationJobRepository(db);
  query = new IssueListQuery({ tracking, jobs, unitOfWork: new SqliteUnitOfWork(db) });
});

const addProject = (id: string, number: number, title: string | null = null) => {
  tracking.ensureProject({ id, owner: "fake", ownerType: "org", number });
  if (title) tracking.setProjectTitle(id, title);
};
const addIssue = (id: string, o: { loaded?: boolean; updatedAt?: string; closed?: boolean; repo?: string; number?: number; origin?: string; assignees?: string[] } = {}) => {
  const loaded = o.loaded ?? true;
  tracking.saveIssue({
    id, projectId: o.origin ?? P1, ghUpdatedAt: o.updatedAt ?? T, closed: o.closed ?? false, contentsLoaded: loaded,
    repo: loaded ? (o.repo ?? "acme/web") : null, number: loaded ? (o.number ?? 12) : null, url: loaded ? `https://h/${id}` : null, assignees: loaded ? (o.assignees ?? []) : null,
  });
};
const onBoard = (project: string, issue: string, on = true) => tracking.saveProjectIssue({ projectId: project, issueId: issue, closed: false, onBoard: on });
const title = (id: string, text: string): Content => ({ id: `title:${id}`, kind: "title", ghId: null, author: null, text, hash: contentHash(text), ghCreatedAt: null, ghUpdatedAt: T, mentions: [] });
const setTitle = (id: string, text: string) => tracking.upsertContents(id, [title(id, text)]);
const translate = (id: string, text: string, sourceText: string) => {
  jobs.enqueue({ projectId: P1, issueId: id, contentIds: [`title:${id}`], reason: "new_issue", occurredAt: T });
  jobs.complete(jobs.claimNext(T)!.id, [{ contentId: `title:${id}`, issueId: id, sourceHash: contentHash(sourceText), text, model: null, translatedAt: T }]);
};
const ids = (v: { issues: readonly { id: string }[] }) => v.issues.map((r) => r.id);

function seed() {
  addProject(P1, 1, "Board 1");
  addProject(P2, 2);
  addProject(P3, 3);
  addIssue("A", { updatedAt: "2026-12-01T03:00:00Z", number: 12, repo: "acme/web" });
  setTitle("A", "ログイン画面が崩れる");
  translate("A", "Màn hình đăng nhập bị vỡ", "ログイン画面が崩れる");
  addIssue("K", { updatedAt: "2026-12-01T02:30:00Z", number: 12, repo: "acme/api", origin: P2 });
  setTitle("K", "APIの認証エラー");
  addIssue("D", { updatedAt: "2026-12-01T02:00:00Z", number: 13 });
  setTitle("D", "別の課題D");
  addIssue("C", { updatedAt: "2026-12-01T01:00:00Z", number: 14, closed: true });
  setTitle("C", "閉じた課題C");
  addIssue("R", { updatedAt: "2026-12-01T00:50:00Z", number: 15 });
  setTitle("R", "離れた課題R");
  addIssue("Z", { updatedAt: "2026-12-01T00:40:00Z", number: 16, origin: P3 });
  setTitle("Z", "別Project課題Z");
  addIssue("E", { loaded: false, updatedAt: "2026-12-02T00:00:00Z" });
  tracking.saveIssueCard({ issueId: "E", repo: "acme/web", number: 5, url: "https://h/E", title: "古い課題E", ghUpdatedAt: T });
  for (const id of ["A", "D", "C", "E"]) onBoard(P1, id);
  onBoard(P1, "R", false);
  onBoard(P2, "A");
  onBoard(P2, "K");
  onBoard(P3, "Z");
  db.raw.prepare("UPDATE tracked_project SET removed_at = ? WHERE id = ?").run(T, P3);
}

describe("010 AC-2 IssueListQuery.list", () => {
  it("mặc định (chưa chọn): project seq nhỏ nhất; issue mở đã tải, mới cập nhật trước; không C, E, R, Z; counts, filter", () => {
    seed();
    const v = query.list({ viewer: V, scope: { kind: "all" } });
    expect(ids(v)).toEqual(["A", "D"]);
    expect(v.counts).toEqual({ open: 2, closed: 1 });
    expect(v.total).toBe(2);
    expect(v.project?.seq).toBe(1);
    expect(v.filter).toEqual({ state: "open", project: 1, q: null, view: "all" });
    expect(v.relevantTab).toBe(false);
    expect(v.projects.map((p) => p.seq)).toEqual([1, 2]);
    expect(v.issues[0]).toMatchObject({ id: "A", repo: "acme/web", number: 12, titleSource: "ログイン画面が崩れる", titleTranslation: { text: "Màn hình đăng nhập bị vỡ", stale: false } });
    expect(query.list({ viewer: V, scope: { kind: "all" } })).toEqual(v);
  });

  it("state closed / all", () => {
    seed();
    expect(ids(query.list({ viewer: V, scope: { kind: "all" }, state: "closed" }))).toEqual(["C"]);
    expect(ids(query.list({ viewer: V, scope: { kind: "all" }, state: "all" }))).toEqual(["A", "D", "C"]);
  });

  it("048 AC-4 project đang xem: chọn P2; P2 bị bỏ thì rơi về P1 và GET không ghi; không có project nào", () => {
    seed();
    tracking.saveViewingProject(V, P2, T);
    const v = query.list({ viewer: V, scope: { kind: "all" } });
    expect(v.project?.seq).toBe(2);
    expect(v.filter.project).toBe(2);
    expect(ids(v)).toEqual(["A", "K"]);
    expect(query.list({ viewer: "u-khac", scope: { kind: "all" } }).project?.seq).toBe(1);
    db.raw.prepare("UPDATE tracked_project SET removed_at = ? WHERE id = ?").run(T, P2);
    expect(query.list({ viewer: V, scope: { kind: "all" } }).project?.seq).toBe(1);
    expect(tracking.getViewingProject(V)).toBe(P2);
    expect(query.list({ viewer: V, scope: { kind: "all" }, project: 9 })).toMatchObject({ project: null, issues: [], counts: { open: 0, closed: 0 }, filter: { project: 9 } });
    expect(tracking.getViewingProject(V)).toBe(P2);
    db.raw.prepare("UPDATE tracked_project SET removed_at = ?").run(T);
    expect(query.list({ viewer: V, scope: { kind: "all" } })).toMatchObject({ project: null, projects: [], issues: [], filter: { project: null } });
  });

  it("lọc project theo onBoard của project đang theo dõi", () => {
    seed();
    const p1 = query.list({ viewer: V, scope: { kind: "all" }, project: 1 });
    expect(ids(p1)).toEqual(["A", "D"]);
    expect(p1.counts).toEqual({ open: 2, closed: 1 });
    expect(p1.project).toMatchObject({ seq: 1, title: "Board 1", owner: "fake", ownerType: "org", number: 1 });
    expect(ids(query.list({ viewer: V, scope: { kind: "all" }, project: 2 }))).toEqual(["A", "K"]);
    for (const project of [3, 9]) {
      const v = query.list({ viewer: V, scope: { kind: "all" }, project });
      expect(v).toMatchObject({ project: null, issues: [], total: 0, counts: { open: 0, closed: 0 }, filter: { project } });
    }
  });

  it("tìm theo số: #12 → hai repo; repo#số; 12 đặt khớp số trước", () => {
    seed();
    expect(ids(query.list({ viewer: V, scope: { kind: "all" }, q: "#12" }))).toEqual(["A"]);
    expect(ids(query.list({ viewer: V, scope: { kind: "all" }, project: 2, q: "#12" }))).toEqual(["A", "K"]);
    expect(ids(query.list({ viewer: V, scope: { kind: "all" }, project: 2, q: "acme/api#12" }))).toEqual(["K"]);
    addIssue("M", { updatedAt: "2026-12-01T04:00:00Z", number: 40 });
    setTitle("M", "12月の障害");
    onBoard(P1, "M");
    expect(ids(query.list({ viewer: V, scope: { kind: "all" }, q: "12" }))).toEqual(["A", "M"]);
    expect(query.list({ viewer: V, scope: { kind: "all" }, q: "  #12 " }).filter.q).toBe("#12");
  });

  it("tìm theo bản dịch title, kể cả bản dịch cũ (stale)", () => {
    seed();
    expect(ids(query.list({ viewer: V, scope: { kind: "all" }, q: "đăng nhập" }))).toEqual(["A"]);
    setTitle("A", "ログイン画面が大きく崩れる"); // nguồn đổi → bản dịch stale
    const v = query.list({ viewer: V, scope: { kind: "all" }, q: "đăng nhập" });
    expect(ids(v)).toEqual(["A"]);
    expect(v.issues[0]!.titleTranslation?.stale).toBe(true);
  });

  it("counts tính sau tìm, trước lọc trạng thái", () => {
    seed();
    const v = query.list({ viewer: V, scope: { kind: "all" }, q: "閉じた", state: "open" });
    expect(v.issues).toEqual([]);
    expect(v.counts).toEqual({ open: 0, closed: 1 });
    expect(v.filter).toEqual({ state: "open", project: 1, q: "閉じた", view: "all" });
  });

  it("trần 100: tìm chạy trước khi cắt", () => {
    addProject(P1, 1);
    for (let n = 1; n <= 150; n++) {
      const id = `B${String(n).padStart(3, "0")}`;
      addIssue(id, { number: n, repo: "acme/bulk", updatedAt: new Date(Date.parse("2026-11-01T00:00:00Z") + n * 60000).toISOString() });
      setTitle(id, n === 1 ? "最古の課題" : `課題 ${n}`);
      onBoard(P1, id);
    }
    const all = query.list({ viewer: V, scope: { kind: "all" } });
    expect(INBOX_LIMIT).toBe(100);
    expect(all.issues).toHaveLength(100);
    expect(all.total).toBe(150);
    expect(ids(all)).not.toContain("B001");
    const found = query.list({ viewer: V, scope: { kind: "all" }, q: "最古" });
    expect(ids(found)).toEqual(["B001"]);
    expect(found.total).toBe(1);
  });

  it("108 AC-7 matchedByNumber: true chỉ với dòng khớp số của dạng \"số hoặc chữ\"; mọi trường hợp khác false", () => {
    seed();
    addIssue("M", { updatedAt: "2026-12-01T04:00:00Z", number: 40 });
    setTitle("M", "12月の障害");
    onBoard(P1, "M");
    onBoard(P2, "M");
    const flags = (v: { issues: readonly { id: string; matchedByNumber: boolean }[] }) => v.issues.map((r) => [r.id, r.matchedByNumber]);
    expect(flags(query.list({ viewer: V, scope: { kind: "all" }, project: 2, q: "12" }))).toEqual([["A", true], ["K", true], ["M", false]]);
    expect(flags(query.list({ viewer: V, scope: { kind: "all" }, project: 2, q: "#12" }))).toEqual([["A", false], ["K", false]]);
    expect(flags(query.list({ viewer: V, scope: { kind: "all" }, project: 2, q: "acme/api#12" }))).toEqual([["K", false]]);
    expect(flags(query.list({ viewer: V, scope: { kind: "all" }, project: 2, q: "障害" }))).toEqual([["M", false]]);
    expect(flags(query.list({ viewer: V, scope: { kind: "all" }, project: 2 }))).toEqual([["M", false], ["A", false], ["K", false]]);
  });

  it("108 AC-6 nextOmittedUpdatedAt = ghUpdatedAt của dòng thứ 101 sau lọc + tìm + sắp; null khi total ≤ 100", () => {
    addProject(P1, 1);
    const at = (n: number) => new Date(Date.parse("2026-11-01T00:00:00Z") + n * 60000).toISOString();
    for (let n = 1; n <= 105; n++) {
      const id = `B${String(n).padStart(3, "0")}`;
      addIssue(id, { number: n, repo: "acme/bulk", updatedAt: at(n), closed: n === 5 });
      setTitle(id, n <= 2 ? `古い課題 ${n}` : `課題 ${n}`);
      onBoard(P1, id);
    }
    // Mở: 104 dòng (B005 đóng), mới trước → dòng 101 là B004 (B105..B006 = 100 dòng, rồi B004).
    const open = query.list({ viewer: V, scope: { kind: "all" } });
    expect(open.total).toBe(104);
    expect(open.issues).toHaveLength(100);
    expect(open.nextOmittedUpdatedAt).toBe(at(4));
    // Tất cả: 105 dòng → dòng 101 là B005.
    expect(query.list({ viewer: V, scope: { kind: "all" }, state: "all" }).nextOmittedUpdatedAt).toBe(at(5));
    // Tìm thu hẹp còn ≤ 100 → null.
    const found = query.list({ viewer: V, scope: { kind: "all" }, q: "古い" });
    expect(found.total).toBe(2);
    expect(found.nextOmittedUpdatedAt).toBeNull();
    // Lọc Đóng: một dòng → null.
    expect(query.list({ viewer: V, scope: { kind: "all" }, state: "closed" }).nextOmittedUpdatedAt).toBeNull();
  });

  it("108 nextOmittedUpdatedAt null khi không có project", () => {
    expect(query.list({ viewer: V, scope: { kind: "all" } })).toMatchObject({ project: null, issues: [], nextOmittedUpdatedAt: null });
  });

  it("chỉ đọc: không ghi hàng nào", () => {
    seed();
    const dump = () => JSON.stringify(["issue", "content", "project_issue", "job", "content_translation"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all()));
    const before = dump();
    query.list({ viewer: V, scope: { kind: "all" }, q: "12", state: "all", project: 1 });
    expect(dump()).toBe(before);
  });
});

describe("031 AC-2 Inbox lọc theo phạm vi", () => {
  const only = (...ids: string[]) => ({ kind: "only" as const, projectIds: new Set(ids) });
  function twoBoards() {
    addProject(P1, 1);
    addProject(P2, 2, "Bảng thứ hai");
    addIssue("IA", { number: 12 });
    setTitle("IA", "ログイン画面が崩れる");
    onBoard(P1, "IA");
    addIssue("IY", { number: 20, origin: P2 });
    setTitle("IY", "二枚目の課題Y");
    onBoard(P2, "IY");
    tracking.setLastTranslatedAt("IY", T);
    tracking.setLastTranslatedAt("IA", T);
    tracking.saveViewingProject(V, P1, T);
  }
  it("member rơi về board được cấp, read state của chính member (103), project ngoài phạm vi = không tồn tại", () => {
    twoBoards();
    const v = query.list({ viewer: V, scope: only(P2) });
    expect(v.project?.seq).toBe(2);
    expect(v.projects.map((p) => p.seq)).toEqual([2]);
    expect(ids(v)).toEqual(["IY"]);
    expect(v.issues.map((r) => [r.id, r.unread, r.lastTranslatedAt])).toEqual([["IY", true, T]]);
    expect(tracking.getViewingProject(V)).toBe(P1);
    const out = query.list({ viewer: V, scope: only(P2), project: 1 });
    expect(out.project).toBeNull();
    expect(out.issues).toEqual([]);
    expect(ids(query.list({ viewer: V, scope: only(P2), q: "#12" }))).toEqual([]);
    expect(ids(query.list({ viewer: V, scope: only(P2), q: "ログイン" }))).toEqual([]);
  });
  it("admin không đổi; phạm vi rỗng → trống", () => {
    twoBoards();
    const a = query.list({ viewer: V, scope: { kind: "all" } });
    expect(a.project?.seq).toBe(1);
    expect(a.issues.find((r) => r.id === "IA")?.unread).toBe(true);
    const e = query.list({ viewer: V, scope: only() });
    expect(e).toMatchObject({ project: null, projects: [], issues: [], counts: { open: 0, closed: 0 } });
  });
});

describe("107 Inbox tab Liên quan tới tôi / Tất cả", () => {
  const ME = "fake-user";
  const OTHER_VIEWER = "user:2";
  const T1 = "2026-12-01T01:00:00.000Z";
  const T2 = "2026-12-01T02:00:00.000Z";
  const at = (min: number) => new Date(Date.parse("2026-11-30T00:00:00Z") + min * 60_000).toISOString();
  const comment = (issueId: string, author: string | null, text: string, when: string): Content => ({
    id: `comment:${issueId}`, kind: "comment", ghId: issueId, author, text, hash: contentHash(text), ghCreatedAt: when, ghUpdatedAt: when, mentions: mentionsOf("comment", text),
  });
  const add = (id: string, n: number, min: number, o: { closed?: boolean; assignees?: string[]; origin?: string; contents?: Content[] } = {}) => {
    addIssue(id, { number: n, updatedAt: at(min), closed: o.closed ?? false, assignees: o.assignees ?? [], origin: o.origin ?? P1 });
    tracking.upsertContents(id, [title(id, `課題${id}`), ...(o.contents ?? [])]);
    onBoard(o.origin ?? P1, id);
  };
  /** Dữ liệu AC-1: X1..X5 liên quan (mở), X6, X7 không, X8 liên quan (đóng), Y1 ở project khác. */
  function seedRelevance() {
    addProject(P1, 1, "Board 1");
    addProject(P2, 2);
    add("X1", 12, 90);
    tracking.saveAssigneeSet("X1", { logins: ["Fake-User"], total: 1 }, T);
    add("X2", 13, 80, { assignees: [ME] });
    add("X3", 14, 70, { contents: [comment("X3", "dong-nghiep", "@fake-user 確認お願いします", T1)] });
    add("X4", 15, 60, { contents: [comment("X4", "FAKE-USER", "対応します。", T1)] });
    add("X5", 16, 50);
    tracking.saveManualInterest(V, "X5", { state: "on", at: T });
    add("X6", 17, 40, { contents: [comment("X6", "tanaka", "@fake-user 見てください", T1)] });
    tracking.saveManualInterest(V, "X6", { state: "off", at: T2 });
    add("X7", 18, 30);
    tracking.saveManualInterest(OTHER_VIEWER, "X7", { state: "on", at: T });
    add("X8", 19, 20, { closed: true, assignees: [ME] });
    add("Y1", 20, 95, { origin: P2, assignees: [ME] });
  }
  const ALL_SCOPE = { kind: "all" } as const;
  /** Repository bọc spy: ghi tên hàm và đối số. */
  function spied() {
    const calls: { name: string; args: unknown[] }[] = [];
    const spy = new Proxy(tracking, {
      get(target, prop, recv) {
        const v = Reflect.get(target, prop, recv);
        if (typeof v !== "function") return v;
        return (...args: unknown[]) => {
          calls.push({ name: String(prop), args });
          return v.apply(target, args);
        };
      },
    });
    return { calls, query: new IssueListQuery({ tracking: spy, jobs, unitOfWork: new SqliteUnitOfWork(db) }) };
  }
  const RELEVANCE_READS = ["getAssigneeSets", "getManualInterests", "listRelevanceContents"];

  it("AC-1 tab mặc định khi đã khớp là relevant: X1..X5 mở theo ghUpdatedAt giảm dần; counts, total; Đóng/Tất cả", () => {
    seedRelevance();
    const v = query.list({ viewer: V, scope: ALL_SCOPE, relevantTo: ME });
    expect(v.filter.view).toBe("relevant");
    expect(v.relevantTab).toBe(true);
    expect(ids(v)).toEqual(["X1", "X2", "X3", "X4", "X5"]);
    expect(v.counts).toEqual({ open: 5, closed: 1 });
    expect(v.total).toBe(5);
    expect(ids(query.list({ viewer: V, scope: ALL_SCOPE, relevantTo: ME, state: "closed" }))).toEqual(["X8"]);
    expect(ids(query.list({ viewer: V, scope: ALL_SCOPE, relevantTo: ME, state: "all" }))).toEqual(["X1", "X2", "X3", "X4", "X5", "X8"]);
    expect(query.list({ viewer: V, scope: ALL_SCOPE, relevantTo: ME, view: "relevant" })).toEqual(v);
  });

  it("AC-1 bản ghi on của người xem khác không làm X7 liên quan; login so không phân biệt hoa thường", () => {
    seedRelevance();
    expect(ids(query.list({ viewer: OTHER_VIEWER, scope: ALL_SCOPE, relevantTo: ME }))).toEqual(["X1", "X2", "X3", "X4", "X6", "X7"]);
    expect(ids(query.list({ viewer: V, scope: ALL_SCOPE, relevantTo: "FAKE-USER" }))).toEqual(["X1", "X2", "X3", "X4", "X5"]);
  });

  it("AC-1 tìm \"12\": chỉ dòng liên quan khớp số có matchedByNumber true", () => {
    seedRelevance();
    add("N12", 12, 100); // không liên quan, cùng số #12 với X1
    const flags = (q: string) => query.list({ viewer: V, scope: ALL_SCOPE, relevantTo: ME, q }).issues.map((r) => [r.id, r.matchedByNumber]);
    expect(flags("12")).toEqual([["X1", true]]);
    expect(query.list({ viewer: V, scope: ALL_SCOPE, relevantTo: ME, view: "all", q: "12" }).issues.map((r) => [r.id, r.matchedByNumber])).toEqual([
      ["N12", true],
      ["X1", true],
    ]);
  });

  it("AC-1 trần: 103 liên quan + 5 không liên quan mới hơn → 100 dòng liên quan, total 103, nextOmittedUpdatedAt của dòng liên quan thứ 101", () => {
    addProject(P1, 1);
    for (let n = 1; n <= 103; n++) add(`R${String(n).padStart(3, "0")}`, n, n, { assignees: [ME] });
    for (let n = 1; n <= 5; n++) add(`U${n}`, 500 + n, 1000 + n);
    const v = query.list({ viewer: V, scope: ALL_SCOPE, relevantTo: ME });
    expect(v.issues).toHaveLength(100);
    expect(v.issues.every((r) => r.id.startsWith("R"))).toBe(true);
    expect(v.total).toBe(103);
    // Mới trước: R103..R004 = 100 dòng, dòng 101 là R003.
    expect(v.nextOmittedUpdatedAt).toBe(at(3));
    const all = query.list({ viewer: V, scope: ALL_SCOPE, relevantTo: ME, view: "all" });
    expect(all.total).toBe(108);
    expect(ids(all).slice(0, 5)).toEqual(["U5", "U4", "U3", "U2", "U1"]);
  });

  it("AC-1 không có project: filter.view và relevantTab vẫn có", () => {
    expect(query.list({ viewer: V, scope: ALL_SCOPE, relevantTo: ME })).toMatchObject({ project: null, issues: [], filter: { view: "relevant" }, relevantTab: true });
    expect(query.list({ viewer: V, scope: ALL_SCOPE, relevantTo: null })).toMatchObject({ project: null, issues: [], filter: { view: "all" }, relevantTab: false });
  });

  it("AC-2 tab all (đã khớp) và người chưa khớp: kết quả như trước 107, không đọc tập assignee / bản ghi tay / content liên quan", () => {
    seedRelevance();
    for (const input of [{}, { q: "12" }, { state: "all" as const }, { state: "closed" as const, q: "課題" }]) {
      const before = query.list({ viewer: V, scope: ALL_SCOPE, ...input });
      expect(before.filter.view).toBe("all");
      expect(before.relevantTab).toBe(false);
      const { calls, query: q } = spied();
      const all = q.list({ viewer: V, scope: ALL_SCOPE, relevantTo: ME, view: "all", ...input });
      expect(all).toEqual({ ...before, relevantTab: true });
      for (const view of [undefined, "relevant" as const, "all" as const]) {
        const unmatched = q.list({ viewer: V, scope: ALL_SCOPE, relevantTo: null, ...(view ? { view } : {}), ...input });
        expect(unmatched).toEqual(before);
      }
      expect(calls.map((c) => c.name).filter((n) => RELEVANCE_READS.includes(n))).toEqual([]);
    }
  });

  it("AC-2 tab relevant: listRelevanceContents không nhận X1, X2 (đang assign), X5 (bản ghi on); không đọc cột text", () => {
    seedRelevance();
    const { calls, query: q } = spied();
    q.list({ viewer: V, scope: ALL_SCOPE, relevantTo: ME, state: "all" });
    const contentReads = calls.filter((c) => c.name === "listRelevanceContents");
    expect(contentReads.length).toBeGreaterThan(0);
    const asked = contentReads.flatMap((c) => c.args[0] as string[]);
    for (const id of ["X1", "X2", "X5", "X8"]) expect(asked).not.toContain(id);
    expect(asked).toEqual(expect.arrayContaining(["X3", "X4", "X6", "X7"]));
    expect(calls.map((c) => c.name)).not.toContain("listContents");
  });
});

describe("111 AC-4 Inbox có khối Đã ghim", () => {
  const ME = "fake-user";
  const OTHER_VIEWER = "user:2";
  const ALL_SCOPE = { kind: "all" } as const;
  const hour = (h: number) => `2026-12-01T${String(h).padStart(2, "0")}:00:00.000Z`;
  const add = (id: string, updatedAt: string, o: { closed?: boolean; assignees?: string[]; origin?: string; loaded?: boolean } = {}) => {
    addIssue(id, { updatedAt, closed: o.closed ?? false, assignees: o.assignees ?? [], origin: o.origin ?? P1, loaded: o.loaded ?? true });
    if (o.loaded !== false) setTitle(id, `課題${id}`);
    onBoard(o.origin ?? P1, id);
  };
  /** X1 assign fake-user, X2, X3 không gì, X4 đóng, X5 Quan tâm tay off; viewer ghim X2, X4, X5, Y1 (project khác), E1 (chỉ có mốc); viewer khác ghim X3. */
  function seedPins() {
    addProject(P1, 1, "Board 1");
    addProject(P2, 2);
    add("X1", hour(5), { assignees: [ME] });
    add("X2", hour(4));
    add("X3", hour(3));
    add("X4", hour(2), { closed: true });
    add("X5", hour(1));
    tracking.saveManualInterest(V, "X5", { state: "off", at: T });
    add("Y1", hour(6), { origin: P2 });
    add("E1", hour(7), { loaded: false });
    for (const id of ["X2", "X4", "X5", "Y1", "E1"]) tracking.saveInboxPin(V, id, T);
    tracking.saveInboxPin(OTHER_VIEWER, "X3", T);
  }
  const pinnedIds = (v: { pinned: readonly { id: string }[] }) => v.pinned.map((r) => r.id);
  function spied() {
    const calls: { name: string; args: unknown[] }[] = [];
    const spy = new Proxy(tracking, {
      get(target, prop, recv) {
        const v = Reflect.get(target, prop, recv);
        if (typeof v !== "function") return v;
        return (...args: unknown[]) => {
          calls.push({ name: String(prop), args });
          return v.apply(target, args);
        };
      },
    });
    return { calls, query: new IssueListQuery({ tracking: spy, jobs, unitOfWork: new SqliteUnitOfWork(db) }) };
  }

  it("chưa khớp, không tìm, lọc Mở: khối X2, X5 (pinned true), danh sách X1, X3 (pinned false); counts gồm dòng ghim; total chỉ danh sách chính", () => {
    seedPins();
    const v = query.list({ viewer: V, scope: ALL_SCOPE });
    expect(pinnedIds(v)).toEqual(["X2", "X5"]);
    expect(v.pinned.every((r) => r.pinned && !r.matchedByNumber)).toBe(true);
    expect(v.pinned[0]).toMatchObject({ titleSource: "課題X2", unread: false });
    expect(ids(v)).toEqual(["X1", "X3"]);
    expect(v.issues.every((r) => !r.pinned)).toBe(true);
    expect(v.counts).toEqual({ open: 4, closed: 1 });
    expect(v.total).toBe(2);
    expect(v.nextOmittedUpdatedAt).toBeNull();
    const closed = query.list({ viewer: V, scope: ALL_SCOPE, state: "closed" });
    expect([pinnedIds(closed), ids(closed)]).toEqual([["X4"], []]);
    const all = query.list({ viewer: V, scope: ALL_SCOPE, state: "all" });
    expect([pinnedIds(all), ids(all)]).toEqual([["X2", "X4", "X5"], ["X1", "X3"]]);
  });

  it("tab Liên quan = liên quan ∪ đã ghim (X5 vẫn ở khối dù đã Bỏ quan tâm); tab Tất cả như người chưa khớp", () => {
    seedPins();
    const rel = query.list({ viewer: V, scope: ALL_SCOPE, relevantTo: ME });
    expect([pinnedIds(rel), ids(rel)]).toEqual([["X2", "X5"], ["X1"]]);
    expect(rel.counts.open).toBe(3);
    expect(rel.total).toBe(1);
    const all = query.list({ viewer: V, scope: ALL_SCOPE, relevantTo: ME, view: "all" });
    expect([pinnedIds(all), ids(all)]).toEqual([["X2", "X5"], ["X1", "X3"]]);
    expect(all).toEqual({ ...query.list({ viewer: V, scope: ALL_SCOPE }), relevantTab: true });
  });

  it("đang tìm: khối rỗng, dòng ghim khớp tìm trong kết quả với pinned true; total và counts như 107", () => {
    seedPins();
    const v = query.list({ viewer: V, scope: ALL_SCOPE, q: "X" });
    expect(v.pinned).toEqual([]);
    expect(v.issues.map((r) => [r.id, r.pinned])).toEqual([["X1", false], ["X2", true], ["X3", false], ["X5", true]]);
    expect(v.total).toBe(4);
    expect(v.counts).toEqual({ open: 4, closed: 1 });
    const rel = query.list({ viewer: V, scope: ALL_SCOPE, relevantTo: ME, q: "X" });
    expect([rel.pinned, ids(rel)]).toEqual([[], ["X1", "X2", "X5"]]);
  });

  it("trần: 101 không ghim + 3 ghim → 100 dòng không ghim, khối 3 dòng, total 101, nextOmittedUpdatedAt của dòng không ghim thứ 101", () => {
    addProject(P1, 1);
    const at = (min: number) => new Date(Date.parse("2026-11-30T00:00:00Z") + min * 60_000).toISOString();
    for (let n = 1; n <= 101; n++) add(`N${String(n).padStart(3, "0")}`, at(n));
    for (let n = 1; n <= 3; n++) {
      add(`G${n}`, at(500 + n));
      tracking.saveInboxPin(V, `G${n}`, T);
    }
    const v = query.list({ viewer: V, scope: ALL_SCOPE });
    expect(pinnedIds(v)).toEqual(["G3", "G2", "G1"]);
    expect(v.issues).toHaveLength(100);
    expect(v.issues.every((r) => r.id.startsWith("N"))).toBe(true);
    expect(v.total).toBe(101);
    expect(v.nextOmittedUpdatedAt).toBe(at(1));
  });

  it("ghim ở project khác, của người xem khác, issue chỉ có mốc không hiện; không có project → pinned []", () => {
    expect(query.list({ viewer: V, scope: ALL_SCOPE }).pinned).toEqual([]);
    seedPins();
    const v = query.list({ viewer: V, scope: ALL_SCOPE, state: "all" });
    expect([...pinnedIds(v), ...ids(v)]).not.toContain("Y1");
    expect([...pinnedIds(v), ...ids(v)]).not.toContain("E1");
    const other = query.list({ viewer: OTHER_VIEWER, scope: ALL_SCOPE });
    expect([pinnedIds(other), ids(other)]).toEqual([["X3"], ["X1", "X2", "X5"]]);
  });

  it("spy: getInboxPins đúng một lần mỗi list; tab Liên quan không đưa X2, X5 cho keepRelevant; tab Tất cả không đọc liên quan", () => {
    seedPins();
    const { calls, query: q } = spied();
    q.list({ viewer: V, scope: ALL_SCOPE, relevantTo: ME });
    expect(calls.filter((c) => c.name === "getInboxPins")).toHaveLength(1);
    const relevanceAsked = calls
      .filter((c) => c.name === "getAssigneeSets" || c.name === "listRelevanceContents")
      .flatMap((c) => c.args[0] as string[])
      .concat(calls.filter((c) => c.name === "getManualInterests").flatMap((c) => c.args[1] as string[]));
    for (const id of ["X2", "X5"]) expect(relevanceAsked).not.toContain(id);
    expect(relevanceAsked).toEqual(expect.arrayContaining(["X1", "X3"]));
    for (const input of [{ relevantTo: ME, view: "all" as const }, {}, { q: "X" }]) {
      calls.length = 0;
      q.list({ viewer: V, scope: ALL_SCOPE, ...input });
      expect(calls.filter((c) => c.name === "getInboxPins")).toHaveLength(1);
      expect(calls.map((c) => c.name).filter((n) => ["getAssigneeSets", "getManualInterests", "listRelevanceContents"].includes(n))).toEqual([]);
    }
  });
});
