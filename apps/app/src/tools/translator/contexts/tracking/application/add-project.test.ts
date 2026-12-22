import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { RecordingEventBus } from "../../../../../shared/testing/recording-event-bus.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { AddProject, type ProjectAdder } from "./add-project.ts";

const HOST = "ghes.example";
const url = (owner: string, n: number) => `https://${HOST}/orgs/${owner}/projects/${n}`;
const ADMIN: ProjectAdder = { userId: 1, scope: { kind: "all" } };
const member = (userId: number, ...ids: string[]): ProjectAdder => ({ userId, scope: { kind: "only", projectIds: new Set(ids) } satisfies ProjectScope });

describe("AddProject (013b AC-5)", () => {
  let db: Database;
  let repo: SqliteTrackingRepository;
  let add: AddProject;
  let transactions: number;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.insertProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [], source: "config", addedBy: null });
    repo.insertProject({ id: "org:x/2", owner: "x", ownerType: "org", number: 2, statusField: "Status", closedStatuses: [], source: "config", addedBy: null });
    repo.insertProject({ id: "org:old/4", owner: "old", ownerType: "org", number: 4, statusField: "S", closedStatuses: ["Z"], source: "config", addedBy: null });
    repo.markBaselined("org:old/4", "2026-11-01T00:00:00.000Z");
    repo.removeProject("org:old/4", "2026-11-02T00:00:00.000Z");
    repo.removeProject("org:x/2", "2026-11-02T00:00:00.000Z");
    transactions = 0;
    const uow = new SqliteUnitOfWork(db);
    add = new AddProject({
      repository: repo,
      unitOfWork: { run: (fn) => (transactions++, uow.run(fn)) },
      ghHost: HOST,
      owners: { list: () => [], replace: () => undefined },
      publisher: new RecordingEventBus(),
      clock: new ControllableClock(),
    });
  });

  it("thêm hàng mới: seq = max + 1, source app, chưa lấy mốc, title null", () => {
    const max = Math.max(...repo.listAllProjects().map((p) => p.seq));
    expect(add.run({ url: url("fake", 2), statusField: "Status", closedStatuses: ["完了"] }, ADMIN)).toEqual({ kind: "added", seq: max + 1, reactivated: false });
    expect(repo.getProject("org:fake/2")).toMatchObject({ source: "app", statusField: "Status", closedStatuses: ["完了"], baselinedAt: null, removedAt: null, title: null, seq: max + 1 });
    expect(transactions).toBe(1);
  });

  it("theo dõi lại hàng đã bỏ: removedAt và baselinedAt null, source app, seq giữ, CloseRule Status + rỗng", () => {
    const before = repo.getProject("org:old/4")!;
    expect(add.run({ url: url("old", 4), statusField: null, closedStatuses: [] }, ADMIN)).toEqual({ kind: "added", seq: before.seq, reactivated: true });
    expect(repo.getProject("org:old/4")).toMatchObject({ removedAt: null, baselinedAt: null, source: "app", seq: before.seq, statusField: "Status", closedStatuses: [] });
  });

  it("đã theo dõi (kể cả khác hoa thường) -> already_tracked, không ghi", () => {
    add.run({ url: url("fake", 2), statusField: null, closedStatuses: [] }, ADMIN);
    const snapshot = JSON.stringify(repo.listAllProjects());
    expect(add.run({ url: url("fake", 2), statusField: null, closedStatuses: [] }, ADMIN)).toMatchObject({ kind: "already_tracked", source: "app" });
    expect(add.run({ url: url("FAKE", 2), statusField: null, closedStatuses: [] }, ADMIN)).toMatchObject({ kind: "already_tracked", source: "app" });
    expect(add.run({ url: url("fake", 1), statusField: null, closedStatuses: [] }, ADMIN)).toEqual({ kind: "already_tracked", seq: 1, source: "config" });
    expect(JSON.stringify(repo.listAllProjects())).toBe(snapshot);
  });

  it("closedStatuses không rỗng mà statusField null -> closed_without_field; URL sai -> invalid; không ghi", () => {
    const snapshot = JSON.stringify(repo.listAllProjects());
    expect(add.run({ url: url("fake", 2), statusField: null, closedStatuses: ["Done"] }, ADMIN)).toEqual({ kind: "invalid", reason: "closed_without_field" });
    expect(add.run({ url: "https://github.com/orgs/a/projects/1", statusField: null, closedStatuses: [] }, ADMIN)).toEqual({ kind: "invalid", reason: "wrong_host" });
    expect(add.run({ url: "abc", statusField: null, closedStatuses: [] }, ADMIN)).toEqual({ kind: "invalid", reason: "invalid_url" });
    expect(JSON.stringify(repo.listAllProjects())).toBe(snapshot);
  });

  it("closedStatuses khử trùng theo tên chuẩn hoá", () => {
    add.run({ url: url("fake", 2), statusField: "Status", closedStatuses: ["Done", "done ", "Closed"] }, ADMIN);
    expect(repo.getProject("org:fake/2")?.closedStatuses).toEqual(["Done", "Closed"]);
  });

  it("không đụng issue, project_issue, job, toast", () => {
    const count = (table: string) => (db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
    const tables = ["issue", "project_issue", "job", "toast"];
    const before = tables.map(count);
    add.run({ url: url("fake", 2), statusField: null, closedStatuses: [] }, ADMIN);
    add.run({ url: url("old", 4), statusField: null, closedStatuses: [] }, ADMIN);
    expect(tables.map(count)).toEqual(before);
  });
});

describe("AddProject theo người thêm (118 AC-10)", () => {
  const AT = "2026-12-16T05:00:00.000Z";
  let db: Database;
  let repo: SqliteTrackingRepository;
  let bus: RecordingEventBus;
  let owners: string[];
  let add: AddProject;
  const input = (owner: string, n: number) => ({ url: url(owner, n), statusField: null, closedStatuses: [] });
  const row = (id: string) => db.raw.prepare("SELECT added_by_user_id, added_at FROM tracked_project WHERE id = ?").get(id);
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.insertProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [], source: "config", addedBy: null });
    // 119: fake/5 hạn chế (giữ ý 118: board đang theo dõi ngoài phạm vi mà không tự cấp được → tracked_not_granted).
    repo.insertProject({ id: "org:fake/5", owner: "fake", ownerType: "org", number: 5, statusField: "Status", closedStatuses: [], source: "app", addedBy: null, restricted: true });
    repo.insertProject({ id: "org:old/4", owner: "old", ownerType: "org", number: 4, statusField: "Status", closedStatuses: [], source: "config", addedBy: { userId: 3, at: "2026-11-01T00:00:00.000Z" } });
    repo.removeProject("org:old/4", "2026-11-02T00:00:00.000Z");
    bus = new RecordingEventBus();
    owners = ["fake", "old"];
    const clock = new ControllableClock();
    clock.set(AT);
    add = new AddProject({ repository: repo, unitOfWork: new SqliteUnitOfWork(db), ghHost: HOST, owners: { list: () => owners, replace: () => undefined }, publisher: bus, clock });
  });

  it("member thêm board mới: hàng app ghi Thêm bởi, một event ProjectAdded", () => {
    expect(add.run(input("fake", 2), member(7))).toEqual({ kind: "added", seq: 4, reactivated: false });
    expect(repo.getProject("org:fake/2")).toMatchObject({ seq: 4, source: "app", addedBy: { userId: 7, at: AT } });
    expect(row("org:fake/2")).toEqual({ added_by_user_id: 7, added_at: AT });
    expect(bus.published).toEqual([{ type: "ProjectAdded", projectId: "org:fake/2", addedBy: 7, reactivated: false, occurredAt: AT }]);
  });

  it("member theo dõi lại board đã bỏ: Thêm bởi ghi đè, event reactivated true", () => {
    expect(add.run(input("old", 4), member(7))).toEqual({ kind: "added", seq: 3, reactivated: true });
    expect(repo.getProject("org:old/4")).toMatchObject({ removedAt: null, source: "app", addedBy: { userId: 7, at: AT } });
    expect(bus.published).toEqual([{ type: "ProjectAdded", projectId: "org:old/4", addedBy: 7, reactivated: true, occurredAt: AT }]);
  });

  it("owner_not_allowed, tracked_not_granted, already_tracked: không ghi, không event", () => {
    const before = JSON.stringify(repo.listAllProjects());
    expect(add.run(input("other", 3), member(7, "org:fake/1"))).toEqual({ kind: "owner_not_allowed" });
    expect(add.run(input("fake", 5), member(7))).toEqual({ kind: "tracked_not_granted", seq: 2 });
    expect(add.run(input("fake", 1), member(7, "org:fake/1"))).toEqual({ kind: "already_tracked", seq: 1, source: "config" });
    owners = [];
    expect(add.run(input("fake", 2), member(7))).toEqual({ kind: "owner_not_allowed" });
    expect(JSON.stringify(repo.listAllProjects())).toBe(before);
    expect(bus.published).toEqual([]);
  });

  it("admin (phạm vi all) thêm board owner ngoài danh sách: added, Thêm bởi 1, event addedBy 1", () => {
    owners = [];
    expect(add.run(input("other", 3), ADMIN)).toMatchObject({ kind: "added", reactivated: false });
    expect(repo.getProject("org:other/3")?.addedBy).toEqual({ userId: 1, at: AT });
    expect(bus.published).toEqual([{ type: "ProjectAdded", projectId: "org:other/3", addedBy: 1, reactivated: false, occurredAt: AT }]);
  });

  it("publish ném → rollback: không có hàng mới", () => {
    bus.failWhen = () => true;
    expect(() => add.run(input("fake", 2), member(7))).toThrow();
    expect(repo.getProject("org:fake/2")).toBeUndefined();
    expect(() => add.run(input("old", 4), member(7))).toThrow();
    expect(repo.getProject("org:old/4")).toMatchObject({ addedBy: { userId: 3 } });
    expect(repo.getProject("org:old/4")?.removedAt).not.toBeNull();
  });
});

describe("AddProject: nhánh tự cấp và cờ hạn chế (119 AC-8, D-1, D-3)", () => {
  const AT = "2026-12-16T05:00:00.000Z";
  let db: Database;
  let repo: SqliteTrackingRepository;
  let bus: RecordingEventBus;
  let add: AddProject;
  const input = (owner: string, n: number) => ({ url: url(owner, n), statusField: null, closedStatuses: [] });
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.insertProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [], source: "config", addedBy: null, restricted: true });
    repo.insertProject({ id: "org:fake/5", owner: "fake", ownerType: "org", number: 5, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
    repo.setProjectTitle("org:fake/5", "Bảng năm");
    bus = new RecordingEventBus();
    const clock = new ControllableClock();
    clock.set(AT);
    add = new AddProject({ repository: repo, unitOfWork: new SqliteUnitOfWork(db), ghHost: HOST, owners: { list: () => ["fake"], replace: () => undefined }, publisher: bus, clock });
  });

  it("board đang theo dõi ngoài phạm vi, không hạn chế → self_grantable { seq, title }: không ghi hàng, không quyền, không event", () => {
    const before = JSON.stringify(repo.listAllProjects());
    expect(add.run(input("fake", 5), member(7))).toEqual({ kind: "self_grantable", seq: 2, title: "Bảng năm" });
    expect(add.run(input("fake", 1), member(7))).toEqual({ kind: "tracked_not_granted", seq: 1 });
    expect(JSON.stringify(repo.listAllProjects())).toBe(before);
    expect(repo.listSelfGrants(["org:fake/5"]).size).toBe(0);
    expect(bus.published).toEqual([]);
  });

  it("hàng mới: admin (all) → không hạn chế; member (only) → hạn chế", () => {
    expect(add.run(input("fake", 2), ADMIN)).toMatchObject({ kind: "added" });
    expect(repo.getProject("org:fake/2")?.restricted).toBe(false);
    expect(add.run(input("fake", 3), member(7))).toMatchObject({ kind: "added" });
    expect(repo.getProject("org:fake/3")?.restricted).toBe(true);
  });

  it("theo dõi lại hàng đã bỏ: restricted true bởi admin → false; restricted false bởi member → true", () => {
    repo.insertProject({ id: "org:fake/7", owner: "fake", ownerType: "org", number: 7, statusField: "Status", closedStatuses: [], source: "app", addedBy: null, restricted: true });
    repo.insertProject({ id: "org:fake/8", owner: "fake", ownerType: "org", number: 8, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
    repo.removeProject("org:fake/7", AT);
    repo.removeProject("org:fake/8", AT);
    expect(add.run(input("fake", 7), ADMIN)).toMatchObject({ kind: "added", reactivated: true });
    expect(repo.getProject("org:fake/7")?.restricted).toBe(false);
    expect(add.run(input("fake", 8), member(7))).toMatchObject({ kind: "added", reactivated: true });
    expect(repo.getProject("org:fake/8")?.restricted).toBe(true);
  });
});
