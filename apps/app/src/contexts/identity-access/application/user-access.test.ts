import { beforeEach, describe, expect, it, vi } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { SqliteUserAccessRepository } from "../infrastructure/sqlite-user-access-repository.ts";
import { SqliteUserAccountRepository } from "../infrastructure/sqlite-user-account-repository.ts";
import type { GrantableTool } from "../domain/tool-access.ts";
import type { CurrentUser } from "./current-user.ts";
import { GrantProjectToAdder } from "./grant-project-to-adder.ts";
import { ReadUserAccess } from "./read-user-access.ts";
import { SetUserAccess } from "./set-user-access.ts";

const catalog: GrantableTool[] = [{ id: "translator", scope: "project" }];

function build() {
  const db = openAppStorage({ path: ":memory:" });
  const clock = new ControllableClock();
  clock.set("2026-12-10T01:00:00Z");
  const accounts = new SqliteUserAccountRepository(db);
  const access = new SqliteUserAccessRepository(db);
  const T = "2026-12-01T00:00:00.000Z";
  accounts.add({ username: "A", usernameKey: "a", role: "admin", passwordHash: "h", createdAt: T });
  accounts.add({ username: "M", usernameKey: "m", role: "member", passwordHash: "h", createdAt: T });
  const set = new SetUserAccess({ accounts, access, unitOfWork: new SqliteUnitOfWork(db), clock, catalog });
  const read = new ReadUserAccess({ access, catalog });
  const user = (userId: number, role: "admin" | "member"): CurrentUser => ({ userId, username: "x", role, sessionTokenHash: "s", mustChangePassword: false });
  return { db, accounts, access, set, read, user };
}

describe("030 AC-5 SetUserAccess", () => {
  let s: ReturnType<typeof build>;
  beforeEach(() => {
    s = build();
  });

  it("ghi, thay thế, thu hồi; granted_at theo Clock", () => {
    expect(s.set.set(2, [{ tool: "translator", projects: ["org:fake/1"] }])).toEqual({ ok: true });
    expect(s.access.grantsOf(2)).toEqual([{ tool: "translator", projects: ["org:fake/1"] }]);
    expect(s.db.raw.prepare("SELECT granted_at FROM user_tool_grant").all()).toEqual([{ granted_at: "2026-12-10T01:00:00.000Z" }]);
    s.set.set(2, [{ tool: "translator", projects: ["org:fake/2"] }]);
    expect(s.access.grantsOf(2)).toEqual([{ tool: "translator", projects: ["org:fake/2"] }]);
    s.set.set(2, []);
    expect(s.access.grantsOf(2)).toEqual([]);
  });

  it("admin → admin_has_full_access (không ghi); không có tài khoản → user_not_found", () => {
    expect(s.set.set(1, [{ tool: "translator", projects: [] }])).toEqual({ ok: false, error: "admin_has_full_access" });
    expect(s.access.grantsOf(1)).toEqual([]);
    expect(s.set.set(99, [])).toEqual({ ok: false, error: "user_not_found" });
  });

  it("lỗi kiểm quyền → đúng mã, quyền cũ giữ nguyên", () => {
    s.set.set(2, [{ tool: "translator", projects: ["org:fake/1"] }]);
    expect(s.set.set(2, [{ tool: "admin", projects: [] }])).toEqual({ ok: false, error: "tool_not_grantable" });
    expect(s.set.set(2, [{ tool: "translator" }])).toEqual({ ok: false, error: "projects_required" });
    expect(s.access.grantsOf(2)).toEqual([{ tool: "translator", projects: ["org:fake/1"] }]);
  });
});

describe("030 AC-6 ReadUserAccess", () => {
  it("đọc mới mỗi request; admin full không đọc bảng quyền", () => {
    const s = build();
    s.set.set(2, [{ tool: "translator", projects: ["org:fake/1"] }]);
    expect(s.read.of(s.user(2, "member"))).toEqual({ kind: "granted", tools: [{ tool: "translator", projects: ["org:fake/1"] }] });
    s.set.set(2, []);
    expect(s.read.of(s.user(2, "member"))).toEqual({ kind: "granted", tools: [] });
    const spy = vi.spyOn(s.access, "grantsOf");
    expect(s.read.of(s.user(1, "admin"))).toEqual({ kind: "full" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("bỏ hàng của tool không còn trong danh mục; tool scope none có projects null", () => {
    const s = build();
    s.access.replaceGrants(2, [{ tool: "cu", projects: [] }, { tool: "x-none", projects: [] }], "t");
    const read = new ReadUserAccess({ access: s.access, catalog: [{ id: "x-none", scope: "none" }] });
    expect(read.of(s.user(2, "member"))).toEqual({ kind: "granted", tools: [{ tool: "x-none", projects: null }] });
  });
});

describe("118 AC-11 addProjectGrant + GrantProjectToAdder", () => {
  let s: ReturnType<typeof build>;
  beforeEach(() => {
    s = build();
  });
  const rows = () => s.db.raw.prepare("SELECT user_id, tool, project_id FROM user_project_grant ORDER BY project_id").all();

  it("addProjectGrant: cộng một hàng, giữ quyền khác; lần hai → exists, một hàng; không có quyền tool → no_tool, không ghi", () => {
    s.set.set(2, [{ tool: "translator", projects: ["org:fake/1"] }]);
    expect(s.access.addProjectGrant(2, "translator", "org:fake/2")).toBe("added");
    expect(s.access.addProjectGrant(2, "translator", "org:fake/2")).toBe("exists");
    expect(s.access.grantsOf(2)).toEqual([{ tool: "translator", projects: ["org:fake/1", "org:fake/2"] }]);
    expect(rows()).toHaveLength(2);
    expect(s.access.addProjectGrant(2, "worklog-assistant", "x")).toBe("no_tool");
    expect(s.access.addProjectGrant(1, "translator", "org:fake/3")).toBe("no_tool");
    expect(rows()).toHaveLength(2);
  });

  it("GrantProjectToAdder: member có tool → cấp; admin, member không tool, tài khoản không có → không làm gì, không lỗi", () => {
    const grant = new GrantProjectToAdder({ accounts: s.accounts, access: s.access });
    s.set.set(2, [{ tool: "translator", projects: ["org:fake/1"] }]);
    grant.handle({ userId: 2, tool: "translator", projectId: "org:fake/2" });
    expect(s.access.grantsOf(2)).toEqual([{ tool: "translator", projects: ["org:fake/1", "org:fake/2"] }]);
    grant.handle({ userId: 1, tool: "translator", projectId: "org:fake/3" });
    expect(s.access.grantsOf(1)).toEqual([]);
    s.set.set(2, []);
    expect(() => grant.handle({ userId: 2, tool: "translator", projectId: "org:fake/4" })).not.toThrow();
    expect(s.access.grantsOf(2)).toEqual([]);
    expect(() => grant.handle({ userId: 99, tool: "translator", projectId: "org:fake/5" })).not.toThrow();
    expect(rows()).toEqual([]);
  });
});
