import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { SetProjectRestricted } from "./set-project-restricted.ts";

// 119 AC-10 (D-1): admin đặt/bỏ cờ "board hạn chế"; không đụng quyền đã cấp, không event (use case không có publisher).

describe("SetProjectRestricted (119 AC-10)", () => {
  let db: Database;
  let repo: SqliteTrackingRepository;
  let set: SetProjectRestricted;

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.insertProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [], source: "config", addedBy: null });
    repo.insertProject({ id: "org:fake/2", owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: [], source: "app", addedBy: { userId: 7, at: "t" } });
    repo.insertProject({ id: "org:fake/3", owner: "fake", ownerType: "org", number: 3, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
    repo.removeProject("org:fake/3", "t");
    db.raw.prepare("INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES ('m7', 'm7', 'member', 'h', 't', 't')").run();
    db.raw.prepare("INSERT INTO user_tool_grant (user_id, tool, granted_at) VALUES (1, 'translator', 't')").run();
    db.raw.prepare("INSERT INTO user_project_grant (user_id, tool, project_id) VALUES (1, 'translator', 'org:fake/2')").run();
    set = new SetProjectRestricted({ repository: repo, unitOfWork: new SqliteUnitOfWork(db) });
  });

  it("board đang theo dõi (mọi nguồn) → ok { seq, restricted }, listProjects có cờ mới; quyền đã có không đổi", () => {
    const grants = () => db.raw.prepare("SELECT * FROM user_project_grant").all();
    const before = grants();
    expect(set.run(2, true)).toEqual({ kind: "ok", seq: 2, restricted: true });
    expect(repo.listProjects().map((p) => [p.seq, p.restricted])).toEqual([[1, false], [2, true]]);
    expect(set.run(1, true)).toEqual({ kind: "ok", seq: 1, restricted: true });
    expect(set.run(2, false)).toEqual({ kind: "ok", seq: 2, restricted: false });
    expect(grants()).toEqual(before);
  });

  it("cùng giá trị hai lần → ok cả hai", () => {
    expect(set.run(2, true)).toEqual({ kind: "ok", seq: 2, restricted: true });
    expect(set.run(2, true)).toEqual({ kind: "ok", seq: 2, restricted: true });
    expect(repo.getProject("org:fake/2")?.restricted).toBe(true);
  });

  it("hàng đã bỏ hoặc seq không có → project_not_found, không ghi", () => {
    expect(set.run(3, true)).toEqual({ kind: "project_not_found" });
    expect(set.run(99, true)).toEqual({ kind: "project_not_found" });
    expect(repo.getProject("org:fake/3")?.restricted).toBe(false);
  });
});
