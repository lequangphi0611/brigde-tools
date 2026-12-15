import { beforeEach, describe, expect, it } from "vitest";
import { contentHash, type Content } from "../contexts/tracking/domain/content.ts";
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
const addIssue = (id: string, o: { loaded?: boolean; updatedAt?: string; closed?: boolean; repo?: string; number?: number; origin?: string } = {}) => {
  const loaded = o.loaded ?? true;
  tracking.saveIssue({
    id, projectId: o.origin ?? P1, ghUpdatedAt: o.updatedAt ?? T, closed: o.closed ?? false, contentsLoaded: loaded,
    repo: loaded ? (o.repo ?? "acme/web") : null, number: loaded ? (o.number ?? 12) : null, url: loaded ? `https://h/${id}` : null, assignees: loaded ? [] : null,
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
    expect(v.filter).toEqual({ state: "open", project: 1, q: null });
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
    expect(v.filter).toEqual({ state: "open", project: 1, q: "閉じた" });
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
