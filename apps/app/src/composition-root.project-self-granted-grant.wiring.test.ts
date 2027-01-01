import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, FAKE_GH_HOST, wireProjectSelfGrantedGrant } from "./composition-root.ts";
import { GrantProjectToAdder } from "./contexts/identity-access/application/grant-project-to-adder.ts";
import type { UserAccessRepository } from "./contexts/identity-access/application/user-access-repository.port.ts";
import { SqliteUserAccessRepository } from "./contexts/identity-access/infrastructure/sqlite-user-access-repository.ts";
import { SqliteUserAccountRepository } from "./contexts/identity-access/infrastructure/sqlite-user-account-repository.ts";
import { InProcessEventBus } from "./shared/infrastructure/events/in-process-event-bus.ts";
import { openAppStorage } from "./shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "./shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "./shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "./shared/testing/controllable-clock.ts";
import { MemorySettingStore } from "./shared/testing/memory-setting-store.ts";
import { RemoveProject } from "./tools/translator/contexts/tracking/application/remove-project.ts";
import { SelfGrantProject, type SelfGrantRequester } from "./tools/translator/contexts/tracking/application/self-grant-project.ts";
import { SettingMemberProjectOwners } from "./tools/translator/contexts/tracking/infrastructure/setting-member-project-owners.ts";
import { SqliteTrackingRepository } from "./tools/translator/contexts/tracking/infrastructure/sqlite-tracking-repository.ts";

// 119 AC-9: Tracking + Identity cùng app.db, bus thật, handler `ProjectSelfGranted` lắp như composition root.

const HOST = "ghes.example";
const T = "2026-12-01T00:00:00.000Z";
const NOW = "2026-12-16T06:00:00.000Z";
const url = (owner: string, n: number) => `https://${HOST}/orgs/${owner}/projects/${n}`;

describe("119 AC-9 wireProjectSelfGrantedGrant", () => {
  let db: Database;
  let tracking: SqliteTrackingRepository;
  let access: SqliteUserAccessRepository;
  let bus: InProcessEventBus;
  let m7: number;

  const build = (accessRepo: UserAccessRepository) => {
    bus = new InProcessEventBus();
    wireProjectSelfGrantedGrant(bus, new GrantProjectToAdder({ accounts: new SqliteUserAccountRepository(db), access: accessRepo }));
    const owners = new SettingMemberProjectOwners(new MemorySettingStore());
    owners.replace(["fake"]);
    const clock = new ControllableClock();
    clock.set(NOW);
    return new SelfGrantProject({ repository: tracking, unitOfWork: new SqliteUnitOfWork(db), ghHost: HOST, owners, publisher: bus, clock });
  };
  const member = (userId: number): SelfGrantRequester => ({ userId, scope: { kind: "only", projectIds: new Set(access.grantsOf(userId).flatMap((g) => g.projects ?? [])) } });
  const history = () => db.raw.prepare("SELECT project_id, user_id, granted_at FROM project_self_grant ORDER BY id").all();

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    tracking = new SqliteTrackingRepository(db);
    tracking.insertProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [], source: "config", addedBy: null, restricted: true });
    tracking.insertProject({ id: "org:fake/5", owner: "fake", ownerType: "org", number: 5, statusField: "Status", closedStatuses: [], source: "app", addedBy: { userId: 1, at: T } });
    tracking.insertProject({ id: "org:other/3", owner: "other", ownerType: "org", number: 3, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
    const accounts = new SqliteUserAccountRepository(db);
    access = new SqliteUserAccessRepository(db);
    accounts.add({ username: "admin", usernameKey: "admin", role: "admin", passwordHash: "h", createdAt: T });
    m7 = accounts.add({ username: "m7", usernameKey: "m7", role: "member", passwordHash: "h", createdAt: T }).id;
    access.replaceGrants(m7, [{ tool: "translator", projects: ["org:fake/1"] }], T);
  });

  it("member tự cấp board không hạn chế → được cấp board trong cùng transaction, giữ quyền cũ; một hàng lịch sử; lần hai already_tracked", () => {
    const grant = build(access);
    const events: string[] = [];
    bus.subscribe("ProjectSelfGranted", (e) => void events.push(e.projectId));
    expect(grant.run(url("fake", 5), member(m7))).toEqual({ kind: "granted", seq: 2 });
    expect(access.grantsOf(m7)).toEqual([{ tool: "translator", projects: ["org:fake/1", "org:fake/5"] }]);
    expect(history()).toEqual([{ project_id: "org:fake/5", user_id: m7, granted_at: NOW }]);
    expect(events).toEqual(["org:fake/5"]);
    expect(grant.run(url("fake", 5), member(m7))).toEqual({ kind: "already_tracked", seq: 2, source: "app" });
    expect(history()).toHaveLength(1);
  });

  it("hạn chế / owner không được phép / không theo dõi / URL sai / admin: không ghi quyền, không lịch sử", () => {
    const grant = build(access);
    access.replaceGrants(m7, [{ tool: "translator", projects: [] }], T);
    expect(grant.run(url("fake", 1), member(m7))).toEqual({ kind: "tracked_not_granted", seq: 1 });
    expect(grant.run(url("other", 3), member(m7))).toEqual({ kind: "owner_not_allowed" });
    expect(grant.run(url("fake", 9), member(m7))).toEqual({ kind: "not_tracked" });
    expect(grant.run("abc", member(m7))).toEqual({ kind: "invalid", reason: "invalid_url" });
    expect(grant.run(url("fake", 5), { userId: 1, scope: { kind: "all" } })).toEqual({ kind: "already_tracked", seq: 2, source: "app" });
    expect(access.grantsOf(m7)).toEqual([{ tool: "translator", projects: [] }]);
    expect(history()).toEqual([]);
  });

  it("handler Identity ném → rollback: không hàng lịch sử, không quyền", () => {
    const throwing: UserAccessRepository = {
      grantsOf: (u) => access.grantsOf(u),
      toolGrantDates: () => access.toolGrantDates(),
      replaceGrants: (u, g, at) => access.replaceGrants(u, g, at),
      addToolGrant: (u, tool, p, at) => access.addToolGrant(u, tool, p, at),
      addProjectGrant: (u, tool, p) => {
        access.addProjectGrant(u, tool, p);
        throw new Error("boom");
      },
      removeProjectGrants: (tool, p) => access.removeProjectGrants(tool, p),
    };
    expect(() => build(throwing).run(url("fake", 5), member(m7))).toThrow("boom");
    expect(history()).toEqual([]);
    expect(access.grantsOf(m7)).toEqual([{ tool: "translator", projects: ["org:fake/1"] }]);
  });

  it("RemoveProject gỡ board → không còn hàng lịch sử tự cấp của board", () => {
    build(access).run(url("fake", 5), member(m7));
    const remove = new RemoveProject({
      repository: tracking,
      audience: { audienceOf: () => new Map(), usernamesOf: () => new Map() },
      unitOfWork: new SqliteUnitOfWork(db),
      publisher: bus,
      clock: new ControllableClock(),
    });
    expect(remove.run(2, { userId: 1, scope: { kind: "all" } })).toMatchObject({ kind: "removed", seq: 2 });
    expect(history()).toEqual([]);
  });
});

describe("119 AC-9 nhánh fake: deps.selfGrantProject / deps.setProjectRestricted (dòng lắp của nhánh fake)", () => {
  it("member tự cấp board không hạn chế qua Identity; admin bật hạn chế → lần sau restricted", () => {
    const deps = buildDeps("fake");
    const db = deps.storage;
    const accounts = new SqliteUserAccountRepository(db);
    const access = new SqliteUserAccessRepository(db);
    const tracking = new SqliteTrackingRepository(db);
    tracking.insertProject({ id: "org:fake/5", owner: "fake", ownerType: "org", number: 5, statusField: "Status", closedStatuses: [], source: "app", addedBy: { userId: 1, at: T } });
    tracking.insertProject({ id: "org:fake/6", owner: "fake", ownerType: "org", number: 6, statusField: "Status", closedStatuses: [], source: "app", addedBy: { userId: 1, at: T } });
    expect(deps.memberProjectOwners.set(["fake"])).toMatchObject({ ok: true });
    const m = accounts.add({ username: "m-fake", usernameKey: "m-fake", role: "member", passwordHash: "h", createdAt: T }).id;
    access.replaceGrants(m, [{ tool: "translator", projects: [] }], T);
    const none = { userId: m, scope: { kind: "only", projectIds: new Set<string>() } } as const;
    const seq5 = tracking.getProject("org:fake/5")!.seq;
    const seq6 = tracking.getProject("org:fake/6")!.seq;

    expect(deps.selfGrantProject(`https://${FAKE_GH_HOST}/orgs/fake/projects/5`, none)).toEqual({ kind: "granted", seq: seq5 });
    expect(access.grantsOf(m)).toEqual([{ tool: "translator", projects: ["org:fake/5"] }]);
    expect(deps.setProjectRestricted(seq6, true, 1)).toEqual({ kind: "ok", seq: seq6, restricted: true });
    expect(deps.selfGrantProject(`https://${FAKE_GH_HOST}/orgs/fake/projects/6`, none)).toEqual({ kind: "tracked_not_granted", seq: seq6 });
    expect(deps.setProjectRestricted(999, false, 1)).toEqual({ kind: "project_not_found" });
    deps.storage.close();
  });
});
