import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { SqliteInviteRepository } from "../infrastructure/sqlite-invite-repository.ts";
import { SqliteUserAccessRepository } from "../infrastructure/sqlite-user-access-repository.ts";
import { SqliteUserAccountRepository } from "../infrastructure/sqlite-user-account-repository.ts";
import { ReadProjectAudience } from "./read-project-audience.ts";
import { RevokeRemovedProject } from "./revoke-removed-project.ts";

// 120a AC-11 (phần Identity) và D-6: thu hồi board đã gỡ; người xem của board.

const T = "2026-12-10T01:00:00.000Z";
const P1 = "org:fake/1";
const P2 = "org:fake/2";

function seed(db: Database) {
  const accounts = new SqliteUserAccountRepository(db);
  const access = new SqliteUserAccessRepository(db);
  const invites = new SqliteInviteRepository(db);
  const add = (username: string, role: "admin" | "member") => accounts.add({ username, usernameKey: username, role, passwordHash: "h", createdAt: T }).id;
  const ids = { admin: add("admin", "admin"), m7: add("m7", "member"), m8: add("m8", "member"), m9: add("m9", "member") };
  return { accounts, access, invites, ids };
}

describe("120a AC-11 RevokeRemovedProject", () => {
  let db: Database;
  let s: ReturnType<typeof seed>;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    s = seed(db);
  });

  it("xoá mọi hàng quyền board, bỏ board khỏi quyền mẫu của mọi link; trạng thái, token giữ; trả số đếm", () => {
    s.access.replaceGrants(s.ids.m7, [{ tool: "translator", projects: [P2] }], T);
    s.access.replaceGrants(s.ids.m8, [{ tool: "translator", projects: [P1, P2] }], T);
    const base = { createdBy: s.ids.admin, createdAt: T, expiresAt: null };
    const a = s.invites.add({ ...base, token: "tok-a", grants: [{ tool: "translator", projects: [P1, P2] }] });
    const b = s.invites.add({ ...base, token: "tok-b", grants: [{ tool: "translator", projects: [P2] }] });
    s.invites.markStopped(b, T, s.ids.admin);
    const c = s.invites.add({ ...base, token: "tok-c", grants: [{ tool: "worklog-assistant", projects: null }] });
    const before = { a: s.invites.findById(a), b: s.invites.findById(b), c: s.invites.findById(c) };

    const counts = new RevokeRemovedProject({ access: s.access, invites: s.invites }).handle({ tool: "translator", projectId: P2 });

    expect(counts).toEqual({ grants: 2, invites: 2 });
    expect(db.raw.prepare("SELECT user_id, tool, project_id FROM user_project_grant").all()).toEqual([{ user_id: s.ids.m8, tool: "translator", project_id: P1 }]);
    expect(s.access.grantsOf(s.ids.m7)).toEqual([{ tool: "translator", projects: [] }]);
    expect(s.invites.findById(a)).toEqual({ ...before.a, grants: [{ tool: "translator", projects: [P1] }] });
    expect(s.invites.findById(b)).toEqual({ ...before.b, grants: [{ tool: "translator", projects: [] }] });
    expect(s.invites.findById(c)).toEqual(before.c);
  });

  it("board không ai có → 0, 0; không đụng tool khác cùng id project", () => {
    s.access.replaceGrants(s.ids.m7, [{ tool: "other", projects: [P2] }], T);
    s.invites.add({ createdBy: s.ids.admin, createdAt: T, expiresAt: null, token: "tok", grants: [{ tool: "other", projects: [P2] }] });
    expect(new RevokeRemovedProject({ access: s.access, invites: s.invites }).handle({ tool: "translator", projectId: P2 })).toEqual({ grants: 0, invites: 0 });
    expect(s.access.grantsOf(s.ids.m7)).toEqual([{ tool: "other", projects: [P2] }]);
    expect(s.invites.list()[0]?.grants).toEqual([{ tool: "other", projects: [P2] }]);
  });
});

describe("120a D-6 ReadProjectAudience", () => {
  let db: Database;
  let s: ReturnType<typeof seed>;
  let clock: ControllableClock;
  let read: ReadProjectAudience;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    s = seed(db);
    clock = new ControllableClock();
    clock.set("2026-12-12T00:00:00Z");
    read = new ReadProjectAudience({ accounts: s.accounts, access: s.access, invites: s.invites, clock });
  });

  it("member có hàng quyền (kể cả đang khoá), không tính admin, tool khác; theo id tăng dần", () => {
    s.access.replaceGrants(s.ids.m9, [{ tool: "translator", projects: [P2] }], T);
    s.access.replaceGrants(s.ids.m7, [{ tool: "translator", projects: [P1, P2] }], T);
    s.access.replaceGrants(s.ids.m8, [{ tool: "other", projects: [P2] }], T);
    s.access.replaceGrants(s.ids.admin, [{ tool: "translator", projects: [P2] }], T);
    s.accounts.lock(s.ids.m9, T);
    const audience = read.audienceOf("translator", [P1, P2, "org:fake/3"]);
    expect(audience.get(P2)).toEqual({ memberIds: [s.ids.m7, s.ids.m9], activeInviteCount: 0 });
    expect(audience.get(P1)).toEqual({ memberIds: [s.ids.m7], activeInviteCount: 0 });
    expect(audience.has("org:fake/3")).toBe(false);
  });

  it("chỉ đếm link mời active có project trong quyền mẫu của tool", () => {
    const base = { createdBy: s.ids.admin, createdAt: T, expiresAt: null };
    s.invites.add({ ...base, token: "a", grants: [{ tool: "translator", projects: [P1, P2] }] });
    s.invites.add({ ...base, token: "b", grants: [{ tool: "translator", projects: [P2] }], expiresAt: "2026-12-11T00:00:00.000Z" });
    const stopped = s.invites.add({ ...base, token: "c", grants: [{ tool: "translator", projects: [P2] }] });
    s.invites.markStopped(stopped, T, s.ids.admin);
    s.invites.add({ ...base, token: "d", grants: [{ tool: "other", projects: [P2] }] });
    s.invites.add({ ...base, token: "e", grants: [{ tool: "translator", projects: [P2] }], expiresAt: "2026-12-20T00:00:00.000Z" });
    const audience = read.audienceOf("translator", [P2]);
    expect(audience.get(P2)).toEqual({ memberIds: [], activeInviteCount: 2 });
  });

  it("usernamesOf: tên theo id, tài khoản không còn thì vắng", () => {
    expect(read.usernamesOf([s.ids.m7, 99, s.ids.admin])).toEqual(new Map([[s.ids.m7, "m7"], [s.ids.admin, "admin"]]));
  });
});
