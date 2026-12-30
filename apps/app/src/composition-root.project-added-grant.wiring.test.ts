import { beforeEach, describe, expect, it } from "vitest";
import { wireProjectAddedGrant } from "./composition-root.ts";
import { GrantProjectToAdder } from "./contexts/identity-access/application/grant-project-to-adder.ts";
import type { UserAccessRepository } from "./contexts/identity-access/application/user-access-repository.port.ts";
import { SqliteUserAccessRepository } from "./contexts/identity-access/infrastructure/sqlite-user-access-repository.ts";
import { SqliteUserAccountRepository } from "./contexts/identity-access/infrastructure/sqlite-user-account-repository.ts";
import { InProcessEventBus } from "./shared/infrastructure/events/in-process-event-bus.ts";
import { openAppStorage } from "./shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "./shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "./shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { MemorySettingStore } from "./shared/testing/memory-setting-store.ts";
import { ControllableClock } from "./shared/testing/controllable-clock.ts";
import { AddProject, type ProjectAdder } from "./tools/translator/contexts/tracking/application/add-project.ts";
import { SettingMemberProjectOwners } from "./tools/translator/contexts/tracking/infrastructure/setting-member-project-owners.ts";
import { SqliteTrackingRepository } from "./tools/translator/contexts/tracking/infrastructure/sqlite-tracking-repository.ts";

// 118 AC-11: Tracking + Identity cùng app.db, bus thật, handler `ProjectAdded` lắp như composition root.

const HOST = "ghes.example";
const T = "2026-12-01T00:00:00.000Z";
const input = (n: number) => ({ url: `https://${HOST}/orgs/fake/projects/${n}`, statusField: null, closedStatuses: [] });

describe("118 AC-11 wireProjectAddedGrant", () => {
  let db: Database;
  let tracking: SqliteTrackingRepository;
  let access: SqliteUserAccessRepository;
  let ids: { admin: number; m7: number; m8: number };

  const build = (accessRepo: UserAccessRepository) => {
    const bus = new InProcessEventBus();
    const accounts = new SqliteUserAccountRepository(db);
    wireProjectAddedGrant(bus, new GrantProjectToAdder({ accounts, access: accessRepo }));
    const owners = new SettingMemberProjectOwners(new MemorySettingStore());
    owners.replace(["fake"]);
    return new AddProject({ repository: tracking, unitOfWork: new SqliteUnitOfWork(db), ghHost: HOST, owners, publisher: bus, clock: new ControllableClock() });
  };
  const member = (userId: number): ProjectAdder => ({ userId, scope: { kind: "only", projectIds: new Set(access.grantsOf(userId).flatMap((g) => g.projects ?? [])) } });
  const admin = (): ProjectAdder => ({ userId: ids.admin, scope: { kind: "all" } });

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    tracking = new SqliteTrackingRepository(db);
    tracking.insertProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [], source: "config", addedBy: null });
    const accounts = new SqliteUserAccountRepository(db);
    access = new SqliteUserAccessRepository(db);
    ids = {
      admin: accounts.add({ username: "admin", usernameKey: "admin", role: "admin", passwordHash: "h", createdAt: T }).id,
      m7: accounts.add({ username: "m7", usernameKey: "m7", role: "member", passwordHash: "h", createdAt: T }).id,
      m8: accounts.add({ username: "m8", usernameKey: "m8", role: "member", passwordHash: "h", createdAt: T }).id,
    };
    access.replaceGrants(ids.m7, [{ tool: "translator", projects: ["org:fake/1"] }], T);
    access.replaceGrants(ids.m8, [{ tool: "translator", projects: [] }], T);
  });

  it("member thêm board → được cấp board đó trong cùng transaction, giữ quyền cũ", () => {
    expect(build(access).run(input(2), member(ids.m7))).toMatchObject({ kind: "added" });
    expect(access.grantsOf(ids.m7)).toEqual([{ tool: "translator", projects: ["org:fake/1", "org:fake/2"] }]);
  });

  it("admin thêm board → không hàng quyền nào cho admin", () => {
    expect(build(access).run(input(3), admin())).toMatchObject({ kind: "added" });
    expect(access.grantsOf(ids.admin)).toEqual([]);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM user_project_grant WHERE project_id = 'org:fake/3'").get()).toEqual({ n: 0 });
  });

  it("member bị thu hồi translator giữa kiểm và thêm → board vẫn được thêm, không cấp gì, không lỗi", () => {
    const adder = member(ids.m8);
    access.replaceGrants(ids.m8, [], T);
    expect(build(access).run(input(4), adder)).toMatchObject({ kind: "added" });
    expect(tracking.getProject("org:fake/4")).toBeDefined();
    expect(access.grantsOf(ids.m8)).toEqual([]);
  });

  it("handler của Identity ném → rollback: không có hàng project, không quyền nào được ghi", () => {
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
    expect(() => build(throwing).run(input(6), member(ids.m7))).toThrow("boom");
    expect(tracking.getProject("org:fake/6")).toBeUndefined();
    expect(access.grantsOf(ids.m7)).toEqual([{ tool: "translator", projects: ["org:fake/1"] }]);
  });
});
