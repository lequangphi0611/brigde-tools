import { beforeEach, describe, expect, it } from "vitest";
import { SqliteTrackingRepository } from "../contexts/tracking/infrastructure/sqlite-tracking-repository.ts";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ViewingProjectQuery } from "./viewing-project.ts";

const V = "local";
const T = "2026-12-01T03:00:00.000Z";

let db: ReturnType<typeof openAppStorage>;
let tracking: SqliteTrackingRepository;
let query: ViewingProjectQuery;

beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  tracking = new SqliteTrackingRepository(db);
  query = new ViewingProjectQuery({ tracking, unitOfWork: new SqliteUnitOfWork(db) });
});

describe("ViewingProjectQuery (048 AC-23)", () => {
  it("không có project: project null, projects rỗng", () => {
    expect(query.get({ viewer: V, scope: { kind: "all" } })).toEqual({ project: null, projects: [] });
  });

  it("project đang xem hiệu lực + projects kèm unreadCount; GET không ghi", () => {
    tracking.ensureProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1 });
    tracking.ensureProject({ id: "org:fake/2", owner: "fake", ownerType: "org", number: 2 });
    tracking.setProjectTitle("org:fake/2", "Bảng thứ hai");
    const first = query.get({ viewer: V, scope: { kind: "all" } });
    expect(first.project).toMatchObject({ seq: 1, owner: "fake", number: 1, unreadCount: 0 });
    expect(first.projects.map((p) => p.seq)).toEqual([1, 2]);
    expect(tracking.getViewingProject(V)).toBeNull();
    tracking.saveViewingProject(V, "org:fake/2", T);
    expect(query.get({ viewer: V, scope: { kind: "all" } }).project).toMatchObject({ seq: 2, title: "Bảng thứ hai" });
    db.raw.prepare("UPDATE tracked_project SET removed_at = ? WHERE id = ?").run(T, "org:fake/2");
    expect(query.get({ viewer: V, scope: { kind: "all" } }).project?.seq).toBe(1);
    expect(tracking.getViewingProject(V)).toBe("org:fake/2");
  });
});

describe("048 AC-20 unreadCount theo project", () => {
  it("issue trên hai board đếm ở cả hai; đã đọc thì giảm", () => {
    tracking.ensureProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1 });
    tracking.ensureProject({ id: "org:fake/2", owner: "fake", ownerType: "org", number: 2 });
    for (const id of ["A", "K"]) {
      tracking.saveIssue({ id, projectId: "org:fake/1", ghUpdatedAt: T, closed: false, contentsLoaded: true, repo: "acme/web", number: 1, url: `https://h/${id}`, assignees: [] });
    }
    for (const [p, i] of [["org:fake/1", "A"], ["org:fake/2", "A"], ["org:fake/2", "K"]] as const) {
      tracking.saveProjectIssue({ projectId: p, issueId: i, closed: false, onBoard: true });
    }
    tracking.updateReadState("A", { unreadSince: T, lastTranslatedAt: T });
    tracking.updateReadState("K", { unreadSince: T, lastTranslatedAt: T });
    const counts = () => query.get({ viewer: V, scope: { kind: "all" } }).projects.map((p) => [p.seq, p.unreadCount]);
    expect(counts()).toEqual([[1, 1], [2, 2]]);
    tracking.updateReadState("A", { unreadSince: null, lastTranslatedAt: T });
    expect(counts()).toEqual([[1, 0], [2, 1]]);
    expect(query.get({ viewer: V, scope: { kind: "all" } }).project?.unreadCount).toBe(0);
  });
});

describe("031 AC-4 ViewingProjectQuery theo phạm vi", () => {
  const only = (...ids: string[]) => ({ kind: "only" as const, projectIds: new Set(ids) });
  it("member: board được cấp, unreadCount 0, không ghi lựa chọn", () => {
    tracking.ensureProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1 });
    tracking.ensureProject({ id: "org:fake/2", owner: "fake", ownerType: "org", number: 2 });
    tracking.saveIssue({ id: "U", projectId: "org:fake/2", ghUpdatedAt: T, closed: false, contentsLoaded: true, repo: "acme/web", number: 1, url: "https://h/U", assignees: [] });
    tracking.saveProjectIssue({ projectId: "org:fake/2", issueId: "U", closed: false, onBoard: true });
    tracking.updateReadState("U", { unreadSince: T, lastTranslatedAt: T });
    expect(query.get({ viewer: V, scope: { kind: "all" } }).projects.map((p) => [p.seq, p.unreadCount])).toEqual([[1, 0], [2, 1]]);
    tracking.saveViewingProject(V, "org:fake/1", T);
    const v = query.get({ viewer: V, scope: only("org:fake/2") });
    expect(v.project?.seq).toBe(2);
    expect(v.projects.map((p) => [p.seq, p.unreadCount])).toEqual([[2, 0]]);
    expect(tracking.getViewingProject(V)).toBe("org:fake/1");
    expect(query.get({ viewer: V, scope: only() })).toEqual({ project: null, projects: [] });
  });
});
