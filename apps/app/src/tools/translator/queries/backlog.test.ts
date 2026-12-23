import { beforeEach, describe, expect, it } from "vitest";
import { contentHash, type Content } from "../contexts/tracking/domain/content.ts";
import { SqliteTrackingRepository } from "../contexts/tracking/infrastructure/sqlite-tracking-repository.ts";
import { SqliteTranslationJobRepository } from "../contexts/translation/infrastructure/sqlite-translation-job-repository.ts";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { BacklogQuery, BACKLOG_LIMIT } from "./backlog.ts";

const V = "local";
const T = "2026-12-01T03:00:00.000Z";
const P1 = "org:fake/1";
const P2 = "org:fake/2";
const P3 = "org:fake/3";

let tracking: SqliteTrackingRepository;
let jobs: SqliteTranslationJobRepository;
let query: BacklogQuery;
let db: ReturnType<typeof openAppStorage>;

beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  tracking = new SqliteTrackingRepository(db);
  jobs = new SqliteTranslationJobRepository(db);
  query = new BacklogQuery({ tracking, jobs, unitOfWork: new SqliteUnitOfWork(db) });
});

const addProject = (id: string, number: number, title: string | null = null) => {
  tracking.ensureProject({ id, owner: "fake", ownerType: "org", number });
  if (title) tracking.setProjectTitle(id, title);
};
const addIssue = (id: string, over: { loaded?: boolean; updatedAt?: string; listening?: boolean } = {}, origin = P1) => {
  const loaded = over.loaded ?? false;
  tracking.saveIssue({
    id, projectId: origin, ghUpdatedAt: over.updatedAt ?? T, closed: false, contentsLoaded: loaded,
    repo: loaded ? "acme/web" : null, number: loaded ? 12 : null, url: loaded ? `https://h/${id}` : null, assignees: loaded ? [] : null,
  });
  if (over.listening === false) tracking.setListening(id, false);
};
const onBoard = (project: string, issue: string, closed = false, on = true) => tracking.saveProjectIssue({ projectId: project, issueId: issue, closed, onBoard: on });
const card = (id: string, over = {}) => tracking.saveIssueCard({ issueId: id, repo: "acme/web", number: 5, url: `https://h/${id}`, title: `card ${id}`, ghUpdatedAt: T, ...over });
const title = (id: string, text: string): Content => ({ id: `title:${id}`, kind: "title", ghId: null, author: null, text, hash: contentHash(text), ghCreatedAt: null, ghUpdatedAt: T, mentions: [] });
const ids = (v: { rows: readonly { id: string }[] }) => v.rows.map((r) => r.id);

function seed() {
  addProject(P1, 1, "Board 1");
  addProject(P2, 2);
  addProject(P3, 3);
  addIssue("E", { updatedAt: "2026-12-01T00:00:00Z" });
  card("E", { ghUpdatedAt: "2026-12-01T01:00:00Z", title: "古い課題E" });
  addIssue("A", { loaded: true, updatedAt: "2026-12-01T03:00:00Z" });
  card("A");
  tracking.upsertContents("A", [title("A", "ログイン")]);
  addIssue("D", { loaded: true, updatedAt: "2026-12-01T02:00:00Z" });
  tracking.upsertContents("D", [title("D", "別の課題D")]);
  addIssue("C", { updatedAt: "2026-12-01T00:30:00Z" });
  addIssue("X", { updatedAt: "2026-12-01T00:10:00Z" });
  addIssue("R", { updatedAt: "2026-12-01T00:20:00Z" });
  addIssue("Y", { updatedAt: "2026-12-01T02:30:00Z" });
  for (const id of ["E", "A", "D"]) onBoard(P1, id);
  onBoard(P1, "C", true);
  onBoard(P1, "X", true);
  onBoard(P1, "R", false, false);
  onBoard(P2, "X");
  onBoard(P2, "Y");
  jobs.enqueue({ projectId: P1, issueId: "A", contentIds: ["title:A"], reason: "new_issue", occurredAt: T });
  const job = jobs.claimNext(T)!;
  jobs.complete(job.id, [{ contentId: "title:A", issueId: "A", sourceHash: contentHash("ログイン"), text: "[vi] ログイン", model: null, translatedAt: T }]);
  tracking.markPolled(P1, T);
  tracking.markPolled(P2, T);
  tracking.removeProject(P3, T);
}

describe("023 AC-5 BacklogQuery", () => {
  it("project 1, open: A, D, E theo updatedAt giảm dần; dòng đã tải/chỉ mốc đúng nguồn; counts, total", () => {
    seed();
    const v = query.get({ viewer: V, scope: { kind: "all" }, project: 1, state: "open" });
    expect(ids(v)).toEqual(["A", "D", "E"]);
    expect(v.rows[0]).toMatchObject({ id: "A", titleSource: "ログイン", titleTranslation: { text: "[vi] ログイン", stale: false }, repo: "acme/web", number: 12, contentsLoaded: true, closedOnBoard: false, listening: true });
    expect(v.rows[1]).toMatchObject({ id: "D", titleSource: "別の課題D", titleTranslation: null, contentsLoaded: true });
    expect(v.rows[2]).toEqual({
      id: "E", repo: "acme/web", number: 5, url: "https://h/E", titleSource: "古い課題E", titleTranslation: null,
      updatedAt: "2026-12-01T01:00:00Z", closedOnBoard: false, contentsLoaded: false, listening: true, status: null, assignees: null, labels: null,
    });
    expect(v.counts).toEqual({ open: 3, closed: 2 });
    expect(v.total).toBe(3);
    expect(v.project).toMatchObject({ seq: 1, title: "Board 1", lastPolledAt: T });
    expect(v.projects.map((p) => p.seq)).toEqual([1, 2]);
  });

  it("state closed / all; đóng theo board", () => {
    seed();
    expect(ids(query.get({ viewer: V, scope: { kind: "all" }, project: 1, state: "closed" })).sort()).toEqual(["C", "X"]);
    expect(query.get({ viewer: V, scope: { kind: "all" }, project: 1, state: "all" }).rows).toHaveLength(5);
    expect(ids(query.get({ viewer: V, scope: { kind: "all" }, project: 2, state: "open" }))).toEqual(["Y", "X"]);
    expect(query.get({ viewer: V, scope: { kind: "all" }, project: 2, state: "closed" }).rows).toEqual([]);
  });

  it("project đã bỏ hoặc lạ → project null; không tham số → seq nhỏ nhất; không project → rỗng", () => {
    seed();
    for (const project of [3, 9]) {
      const v = query.get({ viewer: V, scope: { kind: "all" }, project });
      expect(v).toMatchObject({ project: null, rows: [], counts: { open: 0, closed: 0 }, total: 0 });
      expect(v.projects.map((p) => p.seq)).toEqual([1, 2]);
    }
    expect(query.get({ viewer: V, scope: { kind: "all" } }).project?.seq).toBe(1);
    expect(query.get({ viewer: V, scope: { kind: "all" } }).state).toBe("open");
    tracking.removeProject(P1, T);
    tracking.removeProject(P2, T);
    expect(query.get({ viewer: V, scope: { kind: "all" } })).toMatchObject({ projects: [], project: null });
  });

  it("048 AC-5 project đang xem: chọn P2; project tường minh không ghi; project đã bỏ → null", () => {
    seed();
    tracking.saveViewingProject(V, P2, T);
    const v = query.get({ viewer: V, scope: { kind: "all" } });
    expect(v.project?.seq).toBe(2);
    expect(ids(v)).toEqual(["Y", "X"]);
    expect(query.get({ viewer: V, scope: { kind: "all" }, project: 1 }).project?.seq).toBe(1);
    expect(tracking.getViewingProject(V)).toBe(P2);
    expect(query.get({ viewer: V, scope: { kind: "all" }, project: 3 })).toMatchObject({ project: null, rows: [] });
    expect(query.get({ viewer: "u-khac", scope: { kind: "all" } }).project?.seq).toBe(1);
  });

  it("dòng chỉ mốc chưa có thẻ: title/số/url null, updatedAt = mốc; hoà updatedAt thì id tăng dần", () => {
    addProject(P1, 1);
    addIssue("B", { updatedAt: "2026-12-01T01:00:00Z" });
    addIssue("A", { updatedAt: "2026-12-01T01:00:00Z" });
    onBoard(P1, "A");
    onBoard(P1, "B");
    const v = query.get({ viewer: V, scope: { kind: "all" }, project: 1 });
    expect(ids(v)).toEqual(["A", "B"]);
    expect(v.rows[0]).toMatchObject({ titleSource: null, repo: null, number: null, url: null, updatedAt: "2026-12-01T01:00:00Z" });
  });

  it("project mới chưa quét: lastPolledAt null, rows rỗng", () => {
    addProject(P1, 1);
    expect(query.get({ viewer: V, scope: { kind: "all" }, project: 1 })).toMatchObject({ project: { lastPolledAt: null }, rows: [], total: 0 });
  });

  it("thẻ ưu tiên cho thứ tự; issue không theo dõi có listening false", () => {
    addProject(P1, 1);
    addIssue("A", { updatedAt: "2026-12-01T00:00:00Z", listening: false });
    addIssue("B", { updatedAt: "2026-12-01T01:00:00Z" });
    card("A", { ghUpdatedAt: "2026-12-01T05:00:00Z" });
    onBoard(P1, "A");
    onBoard(P1, "B");
    const v = query.get({ viewer: V, scope: { kind: "all" }, project: 1 });
    expect(ids(v)).toEqual(["A", "B"]);
    expect(v.rows[0]!.listening).toBe(false);
  });

  it("1005 dòng khớp: trả 1000 dòng đầu, total 1005", () => {
    addProject(P1, 1);
    db.raw.exec("BEGIN");
    for (let i = 0; i < BACKLOG_LIMIT + 5; i++) {
      const id = `I${String(i).padStart(4, "0")}`;
      addIssue(id, { updatedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString() });
      onBoard(P1, id);
    }
    db.raw.exec("COMMIT");
    const v = query.get({ viewer: V, scope: { kind: "all" }, project: 1 });
    expect(v.rows).toHaveLength(BACKLOG_LIMIT);
    expect(v.total).toBe(BACKLOG_LIMIT + 5);
    expect(v.rows[0]!.id).toBe("I1004");
    expect(v.counts.open).toBe(BACKLOG_LIMIT + 5);
  });

  it("không ghi gì", () => {
    seed();
    const before = db.raw.prepare("SELECT total_changes() n").get();
    query.get({ viewer: V, scope: { kind: "all" }, project: 1, state: "all" });
    expect(db.raw.prepare("SELECT total_changes() n").get()).toEqual(before);
  });
});

describe("010 AC-4 BacklogQuery có tìm", () => {
  function seedSearch() {
    addProject(P1, 1, "Board 1");
    addIssue("E", { updatedAt: "2026-12-01T00:00:00Z" });
    card("E", { ghUpdatedAt: "2026-12-01T01:00:00Z", title: "古い課題E" });
    addIssue("A", { loaded: true, updatedAt: "2026-12-01T03:00:00Z" });
    tracking.upsertContents("A", [title("A", "ログイン画面が崩れる")]);
    addIssue("D", { loaded: true, updatedAt: "2026-12-01T02:00:00Z" });
    tracking.upsertContents("D", [title("D", "別の課題D")]);
    addIssue("C", { updatedAt: "2026-12-01T00:30:00Z" });
    card("C", { number: 7, title: "閉じた課題C", ghUpdatedAt: "2026-12-01T00:30:00Z" });
    addIssue("N", { updatedAt: "2026-12-01T00:10:00Z" });
    for (const id of ["E", "A", "D", "N"]) onBoard(P1, id);
    onBoard(P1, "C", true);
    jobs.enqueue({ projectId: P1, issueId: "A", contentIds: ["title:A"], reason: "new_issue", occurredAt: T });
    jobs.complete(jobs.claimNext(T)!.id, [{ contentId: "title:A", issueId: "A", sourceHash: contentHash("ログイン画面が崩れる"), text: "Màn hình đăng nhập bị vỡ", model: null, translatedAt: T }]);
  }

  it("#5 → E (thẻ), counts và total sau tìm, filter.q", () => {
    seedSearch();
    const v = query.get({ viewer: V, scope: { kind: "all" }, project: 1, state: "all", q: "#5" });
    expect(ids(v)).toEqual(["E"]);
    expect(v.total).toBe(1);
    expect(v.counts).toEqual({ open: 1, closed: 0 });
    expect(v.filter).toEqual({ q: "#5", statuses: [], labels: [], unassigned: false, view: null });
  });

  it("title thẻ, bản dịch title, title đã tải chưa dịch", () => {
    seedSearch();
    expect(ids(query.get({ viewer: V, scope: { kind: "all" }, project: 1, state: "all", q: "古い" }))).toEqual(["E"]);
    expect(ids(query.get({ viewer: V, scope: { kind: "all" }, project: 1, state: "all", q: "đăng nhập" }))).toEqual(["A"]);
    expect(ids(query.get({ viewer: V, scope: { kind: "all" }, project: 1, state: "all", q: "別の" }))).toEqual(["D"]);
  });

  it("counts tính sau tìm, trước lọc trạng thái", () => {
    seedSearch();
    const v = query.get({ viewer: V, scope: { kind: "all" }, project: 1, state: "open", q: "閉じた" });
    expect(v.rows).toEqual([]);
    expect(v.counts).toEqual({ open: 0, closed: 1 });
    expect(v.total).toBe(0);
  });

  it("N (không có thẻ, chưa tải) không khớp q nào khác null", () => {
    seedSearch();
    for (const q of ["N", "12", "#5", "課題", "acme/web#5"]) expect(ids(query.get({ viewer: V, scope: { kind: "all" }, project: 1, state: "all", q }))).not.toContain("N");
    expect(ids(query.get({ viewer: V, scope: { kind: "all" }, project: 1, state: "all" }))).toContain("N");
  });

  it("q=12: dòng khớp số đứng trước dòng chỉ khớp title mới hơn (Q-1)", () => {
    addProject(P1, 1, "Board 1");
    addIssue("OLD", { updatedAt: "2026-12-01T00:00:00Z" });
    card("OLD", { number: 12, title: "古い課題", ghUpdatedAt: "2026-12-01T00:00:00Z" });
    addIssue("NEW", { updatedAt: "2026-12-01T05:00:00Z" });
    card("NEW", { number: 40, title: "12月の障害", ghUpdatedAt: "2026-12-01T05:00:00Z" });
    onBoard(P1, "OLD");
    onBoard(P1, "NEW");
    expect(ids(query.get({ viewer: V, scope: { kind: "all" }, project: 1, q: "12" }))).toEqual(["OLD", "NEW"]);
  });

  it("không q (hoặc q rỗng) → giống hệt 023, filter.q null", () => {
    seedSearch();
    const base = query.get({ viewer: V, scope: { kind: "all" }, project: 1, state: "all" });
    expect(base.filter).toEqual({ q: null, statuses: [], labels: [], unassigned: false, view: null });
    expect(base.rows).toHaveLength(5);
    expect(query.get({ viewer: V, scope: { kind: "all" }, project: 1, state: "all", q: "   " })).toEqual(base);
  });
});

describe("031 AC-3 Backlog lọc theo phạm vi", () => {
  const only = (...ids: string[]) => ({ kind: "only" as const, projectIds: new Set(ids) });
  it("member chỉ thấy board được cấp", () => {
    addProject(P1, 1);
    addProject(P2, 2);
    addIssue("IA");
    onBoard(P1, "IA");
    addIssue("IY", {}, P2);
    onBoard(P2, "IY");
    addIssue("IZ", {}, P2);
    onBoard(P2, "IZ");
    const v = query.get({ viewer: V, scope: only(P2) });
    expect(v.project?.seq).toBe(2);
    expect(v.projects.map((p) => p.seq)).toEqual([2]);
    expect(v.rows.map((r) => r.id).sort()).toEqual(["IY", "IZ"]);
    expect(query.get({ viewer: V, scope: only(P2), project: 1 })).toMatchObject({ project: null, rows: [] });
    expect(query.get({ viewer: V, scope: { kind: "all" } }).project?.seq).toBe(1);
  });
});

describe("120a AC-13 BacklogQuery project.addedByMe", () => {
  it("true với người thêm, false với người khác, với board config và khi không biết người xem", () => {
    const base = { owner: "fake", ownerType: "org" as const, statusField: "Status", closedStatuses: [] };
    tracking.insertProject({ ...base, id: P1, number: 1, source: "config", addedBy: null });
    tracking.insertProject({ ...base, id: P2, number: 2, source: "app", addedBy: { userId: 7, at: T } });
    const all = { kind: "all" } as const;
    expect(query.get({ viewer: "user:7", viewerUserId: 7, scope: all, project: 2 }).project?.addedByMe).toBe(true);
    expect(query.get({ viewer: "user:8", viewerUserId: 8, scope: all, project: 2 }).project?.addedByMe).toBe(false);
    expect(query.get({ viewer: "user:7", viewerUserId: 7, scope: all, project: 1 }).project?.addedByMe).toBe(false);
    expect(query.get({ viewer: "user:7", scope: all, project: 2 }).project?.addedByMe).toBe(false);
  });
});

describe("134 BacklogQuery lọc Status, Chưa assign ai, Việc có thể nhận", () => {
  const all = { kind: "all" } as const;
  /** Board P1: A Todo/chưa ai, B Doing/alice, C Todo/bob, D Review/chưa ai, E Done (đóng)/chưa ai, F Todo/chưa ai, U Todo/không biết. */
  function seed134() {
    addProject(P1, 1);
    addProject(P2, 2);
    const at = (m: number) => `2026-12-01T02:${String(59 - m).padStart(2, "0")}:00Z`;
    const rows: Array<[string, string | null, string[] | null, boolean]> = [
      ["A", "Todo", [], false],
      ["B", "Doing", ["alice"], false],
      ["C", "Todo", ["bob"], false],
      ["D", "Review", [], false],
      ["E", "Done", [], true],
      ["F", "Todo", [], false],
      ["U", "Todo", null, false],
    ];
    rows.forEach(([id, status, assignees, closed], i) => {
      addIssue(id, { updatedAt: at(i) });
      tracking.saveProjectIssue({ projectId: P1, issueId: id, closed, onBoard: true, status });
      if (assignees) tracking.saveAssigneeSet(id, { logins: assignees, total: assignees.length }, T);
    });
    addIssue("G", { updatedAt: at(0) }, P2);
    tracking.saveProjectIssue({ projectId: P2, issueId: "G", closed: false, onBoard: true, status: "Ready" });
    tracking.saveAssigneeSet("G", { logins: [], total: 0 }, T);
    tracking.markPolled(P1, T);
    tracking.markPolled(P2, T);
  }

  it("AC-1 lọc một hay nhiều Status; chip theo tên với số sau trạng thái; dòng có status, assignees", () => {
    seed134();
    const base = query.get({ viewer: V, scope: all, project: 1 });
    expect(ids(base)).toEqual(["A", "B", "C", "D", "F", "U"]);
    expect(base.statusOptions).toEqual([
      { name: "Doing", count: 1 },
      { name: "Done", count: 0 },
      { name: "Review", count: 1 },
      { name: "Todo", count: 4 },
    ]);
    expect(base.rows.find((r) => r.id === "B")).toMatchObject({ status: "Doing", assignees: ["alice"] });
    expect(base.rows.find((r) => r.id === "A")).toMatchObject({ status: "Todo", assignees: [] });
    const todo = query.get({ viewer: V, scope: all, project: 1, statuses: ["Todo"] });
    expect(ids(todo)).toEqual(["A", "C", "F", "U"]);
    expect(todo.counts).toEqual({ open: 4, closed: 0 });
    expect(todo.filter).toEqual({ q: null, statuses: ["Todo"], labels: [], unassigned: false, view: null });
    expect(ids(query.get({ viewer: V, scope: all, project: 1, statuses: ["Todo", "Review"] }))).toEqual(["A", "C", "D", "F", "U"]);
    expect(ids(query.get({ viewer: V, scope: all, project: 1, statuses: ["Khong-co"] }))).toEqual([]);
    expect(ids(query.get({ viewer: V, scope: all, project: 1, statuses: ["Done"], state: "closed" }))).toEqual(["E"]);
  });

  it("AC-2 + AC-7 chưa assign ai: không biết assignee thì không tính; kết hợp Status; counts sau lọc", () => {
    seed134();
    const un = query.get({ viewer: V, scope: all, project: 1, unassigned: true });
    expect(ids(un)).toEqual(["A", "D", "F"]);
    expect(un.counts).toEqual({ open: 3, closed: 1 });
    expect(un.statusOptions.find((o) => o.name === "Todo")).toEqual({ name: "Todo", count: 2 });
    expect(un.rows.some((r) => r.id === "U")).toBe(false);
    expect(query.get({ viewer: V, scope: all, project: 1 }).rows.find((r) => r.id === "U")?.assignees).toBeNull();
    const both = query.get({ viewer: V, scope: all, project: 1, unassigned: true, statuses: ["Todo"], state: "closed" });
    expect(ids(both)).toEqual([]);
    expect(both.counts).toEqual({ open: 2, closed: 0 });
  });

  it("AC-3 Việc có thể nhận: tập rỗng → không dòng nào; có tập → mở + chưa ai + Status; bỏ qua state/statuses/unassigned", () => {
    seed134();
    const unset = query.get({ viewer: V, scope: all, project: 1, view: "claimable" });
    expect(ids(unset)).toEqual([]);
    expect(unset.claimableStatuses).toEqual([]);
    expect(unset.filter).toEqual({ q: null, statuses: [], labels: [], unassigned: true, view: "claimable" });
    tracking.saveClaimableStatuses(V, P1, ["Todo", "Review"], T);
    const v = query.get({ viewer: V, scope: all, project: 1, view: "claimable", state: "closed", statuses: ["Doing"], unassigned: false });
    expect(ids(v)).toEqual(["A", "D", "F"]);
    expect(v.state).toBe("open");
    expect(v.claimableStatuses).toEqual(["Todo", "Review"]);
    expect(v.filter).toEqual({ q: null, statuses: ["Todo", "Review"], labels: [], unassigned: true, view: "claimable" });
    expect(ids(query.get({ viewer: V, scope: all, project: 1, view: "claimable", q: "#5" }))).toEqual([]);
  });

  it("AC-4 theo người xem và board; Status đã lưu không còn trên board vẫn có chip số 0", () => {
    seed134();
    tracking.saveClaimableStatuses(V, P1, ["Todo"], T);
    tracking.saveClaimableStatuses("user:2", P1, ["Gone"], T);
    expect(query.get({ viewer: V, scope: all, project: 2, view: "claimable" }).claimableStatuses).toEqual([]);
    const other = query.get({ viewer: "user:2", scope: all, project: 1, view: "claimable" });
    expect(ids(other)).toEqual([]);
    expect(other.statusOptions.find((o) => o.name === "Gone")).toEqual({ name: "Gone", count: 0 });
    expect(query.get({ viewer: V, scope: all, project: 1 }).statusOptions.map((o) => o.name)).toEqual(["Doing", "Done", "Review", "Todo"]);
  });
});

describe("135 BacklogQuery lọc label, bộ lọc đã lưu", () => {
  const all = { kind: "all" } as const;
  const F = { state: "open" as const, statuses: [], labels: ["bug"], unassigned: false, claimable: false };
  /** Board P1: A Todo/chưa ai/bug+frontend, B Doing/alice/frontend, C Todo/bob/bug+backend, D Review/chưa ai/backend, E Done (đóng)/bug, F Todo/[], U Todo/chưa quan sát label. */
  function seed135() {
    addProject(P1, 1);
    addProject(P2, 2);
    const at = (m: number) => `2026-12-01T02:${String(59 - m).padStart(2, "0")}:00Z`;
    const rows: Array<[string, string, string[], string[] | null, boolean]> = [
      ["A", "Todo", [], ["bug", "frontend"], false],
      ["B", "Doing", ["alice"], ["frontend"], false],
      ["C", "Todo", ["bob"], ["bug", "backend"], false],
      ["D", "Review", [], ["backend"], false],
      ["E", "Done", [], ["bug"], true],
      ["F", "Todo", [], [], false],
      ["U", "Todo", [], null, false],
    ];
    rows.forEach(([id, status, assignees, labels, closed], i) => {
      addIssue(id, { updatedAt: at(i) });
      tracking.saveProjectIssue({ projectId: P1, issueId: id, closed, onBoard: true, status });
      tracking.saveAssigneeSet(id, { logins: assignees, total: assignees.length }, T);
      if (labels) tracking.saveLabelSet(id, { names: labels, total: labels.length }, T);
    });
    tracking.markPolled(P1, T);
    tracking.markPolled(P2, T);
  }

  it("AC-1 chip label theo tên với số; dòng có labels; nhiều label = có đủ; kết hợp Status; counts sau lọc", () => {
    seed135();
    const base = query.get({ viewer: V, scope: all, project: 1 });
    expect(ids(base)).toEqual(["A", "B", "C", "D", "F", "U"]);
    expect(base.labelOptions).toEqual([
      { name: "backend", count: 2 },
      { name: "bug", count: 2 },
      { name: "frontend", count: 2 },
    ]);
    expect(base.rows.find((r) => r.id === "A")?.labels).toEqual(["bug", "frontend"]);
    expect(base.rows.find((r) => r.id === "F")?.labels).toEqual([]);
    expect(base.rows.find((r) => r.id === "U")?.labels).toBeNull();
    expect(base.savedFilter).toBeNull();

    const bug = query.get({ viewer: V, scope: all, project: 1, labels: ["bug"] });
    expect(ids(bug)).toEqual(["A", "C"]);
    expect(bug.counts).toEqual({ open: 2, closed: 1 });
    expect(bug.filter).toEqual({ q: null, statuses: [], labels: ["bug"], unassigned: false, view: null });
    expect(bug.labelOptions).toEqual([
      { name: "backend", count: 1 },
      { name: "bug", count: 2 },
      { name: "frontend", count: 1 },
    ]);
    expect(bug.statusOptions.find((o) => o.name === "Todo")).toEqual({ name: "Todo", count: 2 });

    expect(ids(query.get({ viewer: V, scope: all, project: 1, labels: ["bug", "frontend"] }))).toEqual(["A"]);
    expect(ids(query.get({ viewer: V, scope: all, project: 1, labels: ["bug"], statuses: ["Todo"], unassigned: true }))).toEqual(["A"]);
    expect(ids(query.get({ viewer: V, scope: all, project: 1, labels: ["bug"], state: "closed" }))).toEqual(["E"]);
    const gone = query.get({ viewer: V, scope: all, project: 1, labels: ["khong-co"] });
    expect(ids(gone)).toEqual([]);
    expect(gone.labelOptions.find((o) => o.name === "khong-co")).toEqual({ name: "khong-co", count: 0 });
  });

  it("Việc có thể nhận bỏ qua label", () => {
    seed135();
    tracking.saveClaimableStatuses(V, P1, ["Todo"], T);
    const v = query.get({ viewer: V, scope: all, project: 1, view: "claimable", labels: ["backend"] });
    expect(ids(v)).toEqual(["A", "F", "U"]);
    expect(v.filter.labels).toEqual([]);
  });

  it("AC-3 bộ lọc đã lưu theo người xem và board: savedFilter trong kết quả; savedFilter() theo project đang xem", () => {
    seed135();
    tracking.saveBacklogFilter(V, P1, F, T);
    tracking.saveBacklogFilter("user:2", P2, { ...F, labels: ["x"] }, T);
    expect(query.get({ viewer: V, scope: all, project: 1 }).savedFilter).toEqual(F);
    expect(query.get({ viewer: V, scope: all, project: 2 }).savedFilter).toBeNull();
    expect(query.get({ viewer: "user:2", scope: all, project: 1 }).savedFilter).toBeNull();
    expect(query.savedFilter({ viewer: V, scope: all })).toEqual({ project: 1, filter: F });
    tracking.saveViewingProject("user:2", P2, T);
    expect(query.savedFilter({ viewer: "user:2", scope: all })).toEqual({ project: 2, filter: { ...F, labels: ["x"] } });
    expect(query.savedFilter({ viewer: "user:3", scope: { kind: "only", projectIds: new Set<string>() } })).toEqual({ project: null, filter: null });
  });
});
