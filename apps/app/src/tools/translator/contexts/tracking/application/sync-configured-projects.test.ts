import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { SqliteConfiguredProjects } from "../infrastructure/sqlite-configured-projects.ts";
import type { PollProjectConfig } from "./poll-cycle.ts";
import { AddProject } from "./add-project.ts";
import { SyncConfiguredProjects } from "./sync-configured-projects.ts";

const p = (n: number, closedStatuses: string[] = []): PollProjectConfig => ({ owner: "o", ownerType: "org", number: n, statusField: "Status", closedStatuses });
const id = (n: number) => `org:o/${n}`;

describe("SyncConfiguredProjects (013a AC-3)", () => {
  let db: Database;
  let repo: SqliteTrackingRepository;
  let clock: ControllableClock;
  let sync: SyncConfiguredProjects;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    clock = new ControllableClock();
    sync = new SyncConfiguredProjects({ repository: repo, unitOfWork: new SqliteUnitOfWork(db), clock });
  });

  /** P1, P2 đã lấy mốc; P3 đã bỏ (seq 3). */
  function seed() {
    sync.run([p(1), p(2), p(3)]);
    for (const n of [1, 2, 3]) repo.markBaselined(id(n), "2026-11-01T00:00:00.000Z");
    sync.run([p(1), p(2)]);
    expect(repo.getProject(id(3))?.removedAt).not.toBeNull();
  }

  it("thêm / cập nhật / theo dõi lại / bỏ trong một lần, đúng số đếm", () => {
    seed();
    clock.set("2026-12-02T00:00:00Z");
    repo.saveIssue({ id: "X", projectId: id(2), ghUpdatedAt: "2026-11-20T00:00:00Z", closed: false, contentsLoaded: false, repo: null, number: null, url: null, assignees: null });
    const result = sync.run([p(1, ["Done"]), p(4), p(3)]);
    expect(result).toEqual({ active: 3, added: 2, updated: 1, removed: 1 });
    expect(repo.getProject(id(1))).toMatchObject({ closedStatuses: ["Done"], baselinedAt: "2026-11-01T00:00:00.000Z", seq: 1 });
    expect(repo.getProject(id(4))).toMatchObject({ seq: 4, baselinedAt: null, removedAt: null });
    expect(repo.getProject(id(3))).toMatchObject({ seq: 3, removedAt: null, baselinedAt: null });
    expect(repo.getProject(id(2))?.removedAt).toBe("2026-12-02T00:00:00.000Z");
    expect(repo.getIssue("X")).toBeDefined();
    expect(repo.listProjects().map((x) => x.seq)).toEqual([1, 3, 4]);
  });

  it("chạy lại cùng cấu hình: không đổi gì", () => {
    seed();
    const before = JSON.stringify(repo.listAllProjects());
    expect(sync.run([p(1), p(2)])).toEqual({ active: 2, added: 0, updated: 0, removed: 0 });
    expect(JSON.stringify(repo.listAllProjects())).toBe(before);
  });

  it("hàng source app không có trong cấu hình thì không bị đụng; trùng cấu hình thì chuyển sang config", () => {
    repo.insertProject({ id: id(9), owner: "o", ownerType: "org", number: 9, statusField: "S", closedStatuses: [], source: "app", addedBy: null });
    repo.insertProject({ id: id(8), owner: "o", ownerType: "org", number: 8, statusField: "S", closedStatuses: ["X"], source: "app", addedBy: null });
    expect(sync.run([p(8, ["Done"])])).toEqual({ active: 2, added: 0, updated: 1, removed: 0 });
    expect(repo.getProject(id(9))).toMatchObject({ source: "app", removedAt: null });
    expect(repo.getProject(id(8))).toMatchObject({ source: "config", statusField: "Status", closedStatuses: ["Done"] });
  });

  it("118 AC-10: hàng config mới addedBy null; config chiếm hàng app do người 7 thêm → addedBy giữ 7", () => {
    const by7 = { userId: 7, at: "2026-12-16T05:00:00.000Z" };
    repo.insertProject({ id: id(8), owner: "o", ownerType: "org", number: 8, statusField: "Status", closedStatuses: [], source: "app", addedBy: by7 });
    sync.run([p(8, ["Done"]), p(5)]);
    expect(repo.getProject(id(5))?.addedBy).toBeNull();
    expect(repo.getProject(id(8))).toMatchObject({ source: "config", addedBy: by7 });
    // Config bỏ rồi theo dõi lại hàng đó: không đụng "Thêm bởi".
    sync.run([p(5)]);
    sync.run([p(5), p(8)]);
    expect(repo.getProject(id(8))).toMatchObject({ removedAt: null, addedBy: by7 });
  });

  it("119 AC-8: hàng config mới → không hạn chế; config chiếm hàng app restricted true → giữ true; theo dõi lại hàng config restricted true → giữ true", () => {
    repo.insertProject({ id: id(8), owner: "o", ownerType: "org", number: 8, statusField: "Status", closedStatuses: [], source: "app", addedBy: { userId: 7, at: "2026-12-16T05:00:00.000Z" }, restricted: true });
    sync.run([p(8, ["Done"]), p(5)]);
    expect(repo.getProject(id(5))?.restricted).toBe(false);
    expect(repo.getProject(id(8))).toMatchObject({ source: "config", restricted: true });
    repo.setProjectRestricted(id(5), true);
    sync.run([p(8)]);
    sync.run([p(8), p(5, ["Done"])]);
    expect(repo.getProject(id(5))).toMatchObject({ removedAt: null, restricted: true });
    expect(repo.getProject(id(8))?.restricted).toBe(true);
  });

  it("lỗi giữa chừng: không đổi gì", () => {
    seed();
    const before = JSON.stringify(repo.listAllProjects());
    const original = repo.removeProject.bind(repo);
    repo.removeProject = (...args) => {
      original(...args);
      throw new Error("boom");
    };
    expect(() => sync.run([p(1, ["Done"]), p(7)])).toThrow("boom");
    expect(JSON.stringify(repo.listAllProjects())).toBe(before);
  });

  it("cấu hình rỗng: bỏ hết project config; SqliteConfiguredProjects.list rỗng", () => {
    seed();
    expect(sync.run([])).toEqual({ active: 0, added: 0, updated: 0, removed: 2 });
    expect(new SqliteConfiguredProjects(repo).list()).toEqual([]);
    sync.run([p(2, ["Done"])]);
    expect(new SqliteConfiguredProjects(repo).list()).toEqual([{ id: id(2), seq: 2, owner: "o", ownerType: "org", number: 2, statusField: "Status", closedStatuses: ["Done"], awaitingBaseline: true }]);
  });

  describe("hàng do wizard thêm (013b AC-6)", () => {
    const fake = (n: number, closedStatuses: string[] = []): PollProjectConfig => ({ owner: "fake", ownerType: "org", number: n, statusField: "Status", closedStatuses });
    const addApp = () => {
      const add = new AddProject({
        repository: repo, unitOfWork: new SqliteUnitOfWork(db), ghHost: "ghes.example", owners: { list: () => [], replace: () => undefined }, publisher: { publish: () => undefined }, clock,
      });
      const admin = { userId: 1, scope: { kind: "all" } } as const;
      add.run({ url: "https://ghes.example/orgs/fake/projects/2", statusField: "Status", closedStatuses: ["完了"] }, admin);
      add.run({ url: "https://ghes.example/orgs/o/projects/3", statusField: null, closedStatuses: [] }, admin);
    };

    it("đồng bộ không bỏ hàng app, kể cả hàng vừa theo dõi lại", () => {
      seed(); // org:o/3 đã bỏ
      sync.run([fake(1)]);
      addApp();
      expect(repo.getProject(id(3))).toMatchObject({ source: "app", removedAt: null });
      expect(sync.run([fake(1)])).toEqual({ active: 3, added: 0, updated: 0, removed: 0 });
      expect(repo.getProject("org:fake/2")).toMatchObject({ source: "app", closedStatuses: ["完了"], removedAt: null });
      expect(repo.getProject(id(3))).toMatchObject({ source: "app", removedAt: null });
    });

    it("config khai báo project hàng app -> chuyển sang config, giữ mốc", () => {
      sync.run([fake(1)]);
      addApp();
      repo.markBaselined("org:fake/2", "2026-11-05T00:00:00.000Z");
      expect(sync.run([fake(1), fake(2, ["Done"])])).toMatchObject({ added: 0, updated: 1, removed: 0 });
      expect(repo.getProject("org:fake/2")).toMatchObject({ source: "config", closedStatuses: ["Done"], baselinedAt: "2026-11-05T00:00:00.000Z" });
    });
  });
});
