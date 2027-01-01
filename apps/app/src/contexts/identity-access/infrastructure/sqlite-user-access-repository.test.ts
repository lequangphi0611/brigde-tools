import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { clearAllTables } from "../../../shared/testing/clear-storage.ts";
import { SqliteUserAccessRepository } from "./sqlite-user-access-repository.ts";
import { SqliteUserAccountRepository } from "./sqlite-user-account-repository.ts";

const T = "2026-12-10T01:00:00.000Z";

describe("030 AC-4 SqliteUserAccessRepository", () => {
  let db: Database;
  let repo: SqliteUserAccessRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteUserAccessRepository(db);
    new SqliteUserAccountRepository(db).add({ username: "M", usernameKey: "m", role: "member", passwordHash: "h", createdAt: T });
  });

  it("replaceGrants rồi replaceGrants [] → grantsOf rỗng", () => {
    repo.replaceGrants(1, [{ tool: "translator", projects: ["org:fake/1"] }], T);
    expect(repo.grantsOf(1)).toEqual([{ tool: "translator", projects: ["org:fake/1"] }]);
    repo.replaceGrants(1, [], T);
    expect(repo.grantsOf(1)).toEqual([]);
    expect(db.raw.prepare("SELECT count(*) n FROM user_project_grant").get()).toEqual({ n: 0 });
  });

  it("grantsOf theo tool rồi project_id; ghi granted_at; thay thế không cộng dồn", () => {
    repo.replaceGrants(1, [{ tool: "translator", projects: ["org:b/2", "org:a/9"] }, { tool: "alpha", projects: null }], T);
    expect(repo.grantsOf(1)).toEqual([
      { tool: "alpha", projects: [] },
      { tool: "translator", projects: ["org:a/9", "org:b/2"] },
    ]);
    expect(db.raw.prepare("SELECT DISTINCT granted_at FROM user_tool_grant").all()).toEqual([{ granted_at: T }]);
    repo.replaceGrants(1, [{ tool: "translator", projects: [] }], T);
    expect(repo.grantsOf(1)).toEqual([{ tool: "translator", projects: [] }]);
  });

  it("sửa quyền: tool đã có giữ ngày cấp cũ, tool mới lấy giờ này, thu hồi rồi cấp lại là ngày mới (220)", () => {
    const grantedAt = () => db.raw.prepare("SELECT tool, granted_at FROM user_tool_grant ORDER BY tool").all();
    const [LATER, LAST] = ["2026-12-20T00:00:00.000Z", "2026-12-21T00:00:00.000Z"];
    repo.replaceGrants(1, [{ tool: "translator", projects: ["org:a/9"] }], T);
    repo.replaceGrants(1, [{ tool: "translator", projects: [] }, { tool: "alpha", projects: null }], LATER);
    expect(grantedAt()).toEqual([{ tool: "alpha", granted_at: LATER }, { tool: "translator", granted_at: T }]);
    repo.replaceGrants(1, [{ tool: "alpha", projects: null }], LATER);
    repo.replaceGrants(1, [{ tool: "translator", projects: [] }], LAST);
    expect(grantedAt()).toEqual([{ tool: "translator", granted_at: LAST }]);
  });

  it("toolGrantDates: mọi tài khoản, kèm lần được cấp gần nhất (224)", () => {
    new SqliteUserAccountRepository(db).add({ username: "N", usernameKey: "n", role: "member", passwordHash: "h", createdAt: T });
    expect(repo.toolGrantDates()).toEqual([]);
    repo.replaceGrants(2, [{ tool: "translator", projects: ["p"] }], T);
    repo.addToolGrant(1, "todo", null, "2026-12-20T00:00:00.000Z");
    expect(repo.toolGrantDates()).toEqual([{ userId: 1, tool: "todo", grantedAt: "2026-12-20T00:00:00.000Z" }, { userId: 2, tool: "translator", grantedAt: T }]);
  });

  it("quyền của tài khoản khác không bị đụng", () => {
    new SqliteUserAccountRepository(db).add({ username: "N", usernameKey: "n", role: "member", passwordHash: "h", createdAt: T });
    repo.replaceGrants(1, [{ tool: "translator", projects: ["p"] }], T);
    repo.replaceGrants(2, [{ tool: "translator", projects: ["q"] }], T);
    repo.replaceGrants(1, [], T);
    expect(repo.grantsOf(2)).toEqual([{ tool: "translator", projects: ["q"] }]);
  });

  it("xoá tài khoản thì quyền biến mất (ON DELETE CASCADE)", () => {
    repo.replaceGrants(1, [{ tool: "translator", projects: ["p"] }, { tool: "alpha", projects: null }], T);
    db.raw.prepare("DELETE FROM user_account WHERE id = 1").run();
    expect(db.raw.prepare("SELECT count(*) n FROM user_tool_grant").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT count(*) n FROM user_project_grant").get()).toEqual({ n: 0 });
  });

  it("clearAllTables xoá cả hai bảng", () => {
    repo.replaceGrants(1, [{ tool: "translator", projects: ["p"] }], T);
    clearAllTables(db);
    expect(db.raw.prepare("SELECT count(*) n FROM user_tool_grant").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT count(*) n FROM user_project_grant").get()).toEqual({ n: 0 });
  });
});

describe("131 addToolGrant", () => {
  let db: Database;
  let repo: SqliteUserAccessRepository;
  const T2 = "2026-12-11T01:00:00.000Z";
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteUserAccessRepository(db);
    new SqliteUserAccountRepository(db).add({ username: "M", usernameKey: "m", role: "member", passwordHash: "h", createdAt: T });
  });

  it("thêm tool mới kèm board; giữ quyền khác", () => {
    repo.replaceGrants(1, [{ tool: "alpha", projects: null }], T);
    repo.addToolGrant(1, "translator", ["org:fake/2", "org:fake/1"], T2);
    expect(repo.grantsOf(1)).toEqual([
      { tool: "alpha", projects: [] },
      { tool: "translator", projects: ["org:fake/1", "org:fake/2"] },
    ]);
  });

  it("tool đã có: chỉ thêm board, không đổi granted_at cũ, idempotent", () => {
    repo.replaceGrants(1, [{ tool: "translator", projects: ["org:fake/1"] }], T);
    repo.addToolGrant(1, "translator", ["org:fake/1", "org:fake/2"], T2);
    repo.addToolGrant(1, "translator", ["org:fake/2"], T2);
    expect(repo.grantsOf(1)).toEqual([{ tool: "translator", projects: ["org:fake/1", "org:fake/2"] }]);
    expect(db.raw.prepare("SELECT granted_at FROM user_tool_grant").all()).toEqual([{ granted_at: T }]);
  });

  it("tool không theo board (null)", () => {
    repo.addToolGrant(1, "alpha", null, T2);
    repo.addToolGrant(1, "alpha", null, T2);
    expect(repo.grantsOf(1)).toEqual([{ tool: "alpha", projects: [] }]);
  });
});
