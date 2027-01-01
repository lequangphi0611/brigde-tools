import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, translatorProjectAudienceOf, wireProjectRemovedRevoke } from "./composition-root.ts";
import { ReadProjectAudience } from "./contexts/identity-access/application/read-project-audience.ts";
import { RevokeRemovedProject } from "./contexts/identity-access/application/revoke-removed-project.ts";
import type { UserAccessRepository } from "./contexts/identity-access/application/user-access-repository.port.ts";
import { SqliteInviteRepository } from "./contexts/identity-access/infrastructure/sqlite-invite-repository.ts";
import { SqliteUserAccessRepository } from "./contexts/identity-access/infrastructure/sqlite-user-access-repository.ts";
import { SqliteUserAccountRepository } from "./contexts/identity-access/infrastructure/sqlite-user-account-repository.ts";
import { InProcessEventBus } from "./shared/infrastructure/events/in-process-event-bus.ts";
import { openAppStorage } from "./shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "./shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "./shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "./shared/testing/controllable-clock.ts";
import type { RevokedCounts } from "./tools/translator/contexts/tracking/application/projects-line.ts";
import { RemoveProject } from "./tools/translator/contexts/tracking/application/remove-project.ts";
import { SqliteTrackingRepository } from "./tools/translator/contexts/tracking/infrastructure/sqlite-tracking-repository.ts";

// 120a AC-11 (phần Identity + wiring): Tracking + Identity cùng app.db, bus thật, handler `ProjectRemoved` lắp như composition root.

const T = "2026-12-01T00:00:00.000Z";
const P1 = "org:fake/1";
const P2 = "org:fake/2";
const ADMIN_SCOPE = { kind: "all" } as const;

describe("120a AC-11 wireProjectRemovedRevoke", () => {
  let db: Database;
  let tracking: SqliteTrackingRepository;
  let access: SqliteUserAccessRepository;
  let invites: SqliteInviteRepository;
  let ids: { admin: number; m7: number; m8: number };
  let links: { a: number; b: number; c: number };

  const build = (accessRepo: UserAccessRepository, onRevoked?: (c: RevokedCounts) => void) => {
    const bus = new InProcessEventBus();
    const accounts = new SqliteUserAccountRepository(db);
    const clock = new ControllableClock();
    clock.set("2026-12-16T05:00:00Z");
    wireProjectRemovedRevoke(bus, new RevokeRemovedProject({ access: accessRepo, invites }), onRevoked);
    const audience = translatorProjectAudienceOf(new ReadProjectAudience({ accounts, access: accessRepo, invites, clock }));
    return new RemoveProject({ repository: tracking, audience, unitOfWork: new SqliteUnitOfWork(db), publisher: bus, clock });
  };
  const grantRows = () => db.raw.prepare("SELECT user_id, project_id FROM user_project_grant ORDER BY user_id, project_id").all();
  const templates = () => [links.a, links.b, links.c].map((id) => invites.findById(id)?.grants);

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    tracking = new SqliteTrackingRepository(db);
    tracking.insertProject({ id: P1, owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [], source: "config", addedBy: null });
    const accounts = new SqliteUserAccountRepository(db);
    access = new SqliteUserAccessRepository(db);
    invites = new SqliteInviteRepository(db);
    const add = (u: string, role: "admin" | "member") => accounts.add({ username: u, usernameKey: u, role, passwordHash: "h", createdAt: T }).id;
    ids = { admin: add("admin", "admin"), m7: add("m7", "member"), m8: add("m8", "member") };
    tracking.insertProject({ id: P2, owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: [], source: "app", addedBy: { userId: ids.m7, at: T } });
    access.replaceGrants(ids.m7, [{ tool: "translator", projects: [P2] }], T);
    access.replaceGrants(ids.m8, [{ tool: "translator", projects: [P1, P2] }], T);
    const base = { createdBy: ids.admin, createdAt: T, expiresAt: null };
    links = {
      a: invites.add({ ...base, token: "tok-a", grants: [{ tool: "translator", projects: [P1, P2] }] }),
      b: invites.add({ ...base, token: "tok-b", grants: [{ tool: "translator", projects: [P2] }] }),
      c: invites.add({ ...base, token: "tok-c", grants: [{ tool: "worklog-assistant", projects: null }] }),
    };
    invites.markStopped(links.b, T, ids.admin);
  });

  it("admin gỡ → quyền board bị xoá, board bỏ khỏi quyền mẫu mọi link trong cùng transaction; số đếm qua onRevoked", () => {
    const counts: RevokedCounts[] = [];
    expect(build(access, (c) => counts.push(c)).run(2, { userId: ids.admin, scope: ADMIN_SCOPE })).toMatchObject({ kind: "removed", seq: 2 });
    expect(grantRows()).toEqual([{ user_id: ids.m8, project_id: P1 }]);
    expect(templates()).toEqual([[{ tool: "translator", projects: [P1] }], [{ tool: "translator", projects: [] }], [{ tool: "worklog-assistant", projects: null }]]);
    expect(counts).toEqual([{ grants: 2, invites: 2 }]);
  });

  it("người xem của board đọc từ Identity: member khác có quyền → shared_with_others, không ghi gì", () => {
    const m7 = { userId: ids.m7, scope: { kind: "only", projectIds: new Set([P2]) } } as const;
    expect(build(access).run(2, m7)).toEqual({ kind: "denied", reason: "shared_with_others", seq: 2 });
    expect(grantRows()).toHaveLength(3);
    expect(tracking.getProject(P2)?.removedAt).toBeNull();
  });

  it("handler của Identity ném → rollback: board không bị gỡ, quyền và quyền mẫu giữ nguyên", () => {
    const throwing: UserAccessRepository = {
      grantsOf: (u) => access.grantsOf(u),
      toolGrantDates: () => access.toolGrantDates(),
      replaceGrants: (u, g, at) => access.replaceGrants(u, g, at),
      addToolGrant: (u, tool, p, at) => access.addToolGrant(u, tool, p, at),
      addProjectGrant: (u, tool, p) => access.addProjectGrant(u, tool, p),
      removeProjectGrants: (tool, p) => {
        access.removeProjectGrants(tool, p);
        throw new Error("boom");
      },
    };
    expect(() => build(throwing).run(2, { userId: ids.admin, scope: ADMIN_SCOPE })).toThrow("boom");
    expect(tracking.getProject(P2)?.removedAt).toBeNull();
    expect(grantRows()).toHaveLength(3);
    expect(templates()[0]).toEqual([{ tool: "translator", projects: [P1, P2] }]);
  });
});

describe("120a AC-11 nhánh fake: deps.removeProject thu hồi quyền board (dòng lắp của nhánh fake)", () => {
  it("member mất hàng quyền board đã gỡ; previewProjectRemoval đếm member mất quyền", () => {
    const deps = buildDeps("fake");
    const db = deps.storage;
    const accounts = new SqliteUserAccountRepository(db);
    const access = new SqliteUserAccessRepository(db);
    const tracking = new SqliteTrackingRepository(db);
    tracking.insertProject({ id: P2, owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: [], source: "app", addedBy: { userId: 1, at: T } });
    const m = accounts.add({ username: "m-fake", usernameKey: "m-fake", role: "member", passwordHash: "h", createdAt: T }).id;
    access.replaceGrants(m, [{ tool: "translator", projects: [P1, P2] }], T);
    const seq = tracking.getProject(P2)!.seq;
    expect(deps.previewProjectRemoval(seq, { userId: 1, scope: ADMIN_SCOPE })).toMatchObject({ kind: "ok", memberCount: 1 });
    expect(deps.removeProject(seq, { userId: 1, scope: ADMIN_SCOPE })).toMatchObject({ kind: "removed", seq });
    expect(access.grantsOf(m)).toEqual([{ tool: "translator", projects: [P1] }]);
    deps.storage.close();
  });
});
