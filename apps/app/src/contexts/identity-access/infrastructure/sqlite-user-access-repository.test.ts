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
