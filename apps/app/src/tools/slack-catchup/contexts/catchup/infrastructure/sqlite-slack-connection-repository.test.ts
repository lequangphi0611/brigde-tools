import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { StoredSlackConnection } from "../application/slack-connection-repository.port.ts";
import { SqliteSlackConnectionRepository } from "./sqlite-slack-connection-repository.ts";

let db: Database;
let repository: SqliteSlackConnectionRepository;
const row = (over: Partial<StoredSlackConnection> = {}): StoredSlackConnection => ({
  userId: 1,
  workspaceId: 1,
  sealedToken: "v1:a",
  tokenHint: "…AAAA",
  teamId: "T1",
  slackUserId: "U1",
  enterpriseId: "E1",
  rejectedReason: null,
  savedAt: "t0",
  checkedAt: "t0",
  ...over,
});

beforeEach(() => {
  db = openDatabase(":memory:");
  runMigrations(db, loadMigrations());
  repository = new SqliteSlackConnectionRepository(db);
});
afterEach(() => db.close());

describe("174 SqliteSlackConnectionRepository", () => {
  it("lưu, đọc theo người và workspace", () => {
    expect([repository.of(1, 1), repository.listOf(1), repository.countForWorkspace(1)]).toEqual([null, [], 0]);
    repository.save(row({ workspaceId: 2, enterpriseId: null }));
    repository.save(row());
    repository.save(row({ userId: 2, sealedToken: "v1:c" }));
    expect(repository.of(1, 1)).toEqual(row());
    expect(repository.listOf(1)).toEqual([row(), row({ workspaceId: 2, enterpriseId: null })]);
    expect([1, 2, 3].map((id) => repository.countForWorkspace(id))).toEqual([2, 1, 0]);
  });

  it("AC-8 lưu lại thay trọn hàng, bỏ đánh dấu; token cũ không còn trong bảng; xoá là xoá hẳn", () => {
    repository.save(row({ rejectedReason: "slack_rejected" }));
    const next = row({ sealedToken: "v1:b", tokenHint: "…BBBB", slackUserId: "U9", savedAt: "t1", checkedAt: "t1" });
    repository.save(next);
    expect(db.raw.prepare("SELECT sealed_token FROM catchup_connection").all()).toEqual([{ sealed_token: "v1:b" }]);
    expect(repository.of(1, 1)).toEqual(next);
    expect([repository.delete(1, 1), repository.delete(1, 1)]).toEqual([true, false]);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM catchup_connection").get()).toEqual({ n: 0 });
  });

  it("178 AC-1 xoá kết nối của mọi người ở một workspace, workspace khác giữ nguyên", () => {
    for (const over of [{}, { userId: 2 }, { workspaceId: 2 }]) repository.save(row(over));
    expect([repository.deleteForWorkspace(1), repository.deleteForWorkspace(1)]).toEqual([2, 0]);
    expect(db.raw.prepare("SELECT user_id, workspace_id FROM catchup_connection").all()).toEqual([{ user_id: 1, workspace_id: 2 }]);
  });

  it("AC-7 đánh dấu và bỏ đánh dấu chỉ khi token chưa bị thay", () => {
    repository.save(row());
    expect(repository.markRejected(1, 1, "slack_rejected", "v1:khac")).toBe(false);
    expect(repository.markRejected(1, 1, "slack_rejected", "v1:a")).toBe(true);
    expect(repository.markRejected(1, 1, "slack_rejected", "v1:a")).toBe(false);
    expect(repository.markRejected(1, 1, "scope_changed", "v1:a")).toBe(true);
    expect(repository.of(1, 1)?.rejectedReason).toBe("scope_changed");
    expect(repository.markChecked(1, 1, "t5", "v1:khac")).toBe(false);
    expect(repository.markChecked(1, 1, "t5", "v1:a")).toBe(true);
    expect(repository.of(1, 1)).toEqual(row({ checkedAt: "t5" }));
  });

  it("AC-3 enterprise id của các kết nối khác, của mọi người, bỏ trùng và bỏ trống", () => {
    repository.save(row());
    repository.save(row({ workspaceId: 2, enterpriseId: "E2" }));
    repository.save(row({ userId: 2, enterpriseId: "E2" }));
    repository.save(row({ userId: 3, enterpriseId: null }));
    expect(repository.otherEnterpriseIds(1, 1)).toEqual(["E2"]);
    expect(repository.otherEnterpriseIds(9, 9)).toEqual(["E1", "E2"]);
  });
});
