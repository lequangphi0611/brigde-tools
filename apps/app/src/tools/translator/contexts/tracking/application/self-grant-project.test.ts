import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { RecordingEventBus } from "../../../../../shared/testing/recording-event-bus.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { SelfGrantProject, type SelfGrantRequester } from "./self-grant-project.ts";

// 119 AC-9 (phần Tracking): quyết định, lịch sử tự cấp, event; cấp quyền thật qua Identity ở file wiring cạnh composition root.

const HOST = "ghes.example";
const AT = "2026-12-16T06:00:00.000Z";
const url = (owner: string, n: number) => `https://${HOST}/orgs/${owner}/projects/${n}`;
const member = (userId: number, ...ids: string[]): SelfGrantRequester => ({ userId, scope: { kind: "only", projectIds: new Set(ids) } satisfies ProjectScope });
const ADMIN: SelfGrantRequester = { userId: 1, scope: { kind: "all" } };

describe("SelfGrantProject (119 AC-9, D-4)", () => {
  let db: Database;
  let repo: SqliteTrackingRepository;
  let bus: RecordingEventBus;
  let owners: string[];
  let ownerReads: number;
  let grant: SelfGrantProject;
  const historyRows = () => db.raw.prepare("SELECT project_id, user_id, granted_at FROM project_self_grant ORDER BY id").all();

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.insertProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [], source: "config", addedBy: null, restricted: true });
    repo.insertProject({ id: "org:fake/5", owner: "fake", ownerType: "org", number: 5, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
    repo.insertProject({ id: "org:other/3", owner: "other", ownerType: "org", number: 3, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
    repo.insertProject({ id: "org:fake/6", owner: "fake", ownerType: "org", number: 6, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
    repo.removeProject("org:fake/6", AT);
    bus = new RecordingEventBus();
    owners = ["fake"];
    ownerReads = 0;
    const clock = new ControllableClock();
    clock.set(AT);
    grant = new SelfGrantProject({
      repository: repo,
      unitOfWork: new SqliteUnitOfWork(db),
      ghHost: HOST,
      owners: { list: () => (ownerReads++, owners), replace: () => undefined },
      publisher: bus,
      clock,
    });
  });

  it("board đang theo dõi, ngoài phạm vi, owner được phép, không hạn chế → granted { seq }; một hàng lịch sử; đúng một event ProjectSelfGranted", () => {
    expect(grant.run(url("FAKE", 5), member(7, "org:fake/1"))).toEqual({ kind: "granted", seq: 2 });
    expect(historyRows()).toEqual([{ project_id: "org:fake/5", user_id: 7, granted_at: AT }]);
    expect(bus.published).toEqual([{ type: "ProjectSelfGranted", projectId: "org:fake/5", userId: 7, occurredAt: AT }]);
  });

  it("trong phạm vi → already_tracked { seq, source }; hạn chế → tracked_not_granted { seq }; owner không được phép → owner_not_allowed; không theo dõi (kể cả đã bỏ) → not_tracked; URL sai → invalid; không ghi, không event", () => {
    const before = JSON.stringify(repo.listAllProjects());
    expect(grant.run(url("fake", 5), member(7, "org:fake/5"))).toEqual({ kind: "already_tracked", seq: 2, source: "app" });
    expect(grant.run(url("fake", 1), member(7))).toEqual({ kind: "tracked_not_granted", seq: 1 });
    expect(grant.run(url("other", 3), member(7))).toEqual({ kind: "owner_not_allowed" });
    expect(grant.run(url("fake", 9), member(7))).toEqual({ kind: "not_tracked" });
    expect(grant.run(url("fake", 6), member(7))).toEqual({ kind: "not_tracked" });
    expect(grant.run("abc", member(7))).toEqual({ kind: "invalid", reason: "invalid_url" });
    expect(grant.run("https://github.com/orgs/fake/projects/5", member(7))).toEqual({ kind: "invalid", reason: "wrong_host" });
    owners = [];
    expect(grant.run(url("fake", 5), member(7))).toEqual({ kind: "owner_not_allowed" });
    expect(historyRows()).toEqual([]);
    expect(bus.published).toEqual([]);
    expect(JSON.stringify(repo.listAllProjects())).toBe(before);
  });

  it("phạm vi all (admin) → already_tracked hoặc not_tracked, không đọc danh sách owner, không bao giờ ghi", () => {
    expect(grant.run(url("fake", 5), ADMIN)).toEqual({ kind: "already_tracked", seq: 2, source: "app" });
    expect(grant.run(url("fake", 1), ADMIN)).toEqual({ kind: "already_tracked", seq: 1, source: "config" });
    expect(grant.run(url("fake", 9), ADMIN)).toEqual({ kind: "not_tracked" });
    expect(ownerReads).toBe(0);
    expect(historyRows()).toEqual([]);
    expect(bus.published).toEqual([]);
  });

  it("tự cấp lại (sau khi bị thu hồi) là lượt mới", () => {
    grant.run(url("fake", 5), member(7));
    grant.run(url("fake", 5), member(7));
    expect(historyRows()).toHaveLength(2);
    expect(bus.published).toHaveLength(2);
  });

  it("publish ném → rollback: không hàng lịch sử", () => {
    bus.failWhen = () => true;
    expect(() => grant.run(url("fake", 5), member(7))).toThrow();
    expect(historyRows()).toEqual([]);
  });
});
