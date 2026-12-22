import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { clearAllTables } from "../../../shared/testing/clear-storage.ts";
import { SqliteWhatsNewSeenRepository } from "./sqlite-whats-new-seen-repository.ts";

describe("125 SqliteWhatsNewSeenRepository (D-5, AC-10)", () => {
  let db: Database;
  let repo: SqliteWhatsNewSeenRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteWhatsNewSeenRepository(db);
  });

  it("chưa đánh dấu → rỗng", () => {
    expect([...repo.seenBatchIds(7)]).toEqual([]);
  });

  it("markSeen theo đúng một tài khoản; tài khoản khác không bị ảnh hưởng", () => {
    repo.markSeen(7, ["2026-12-20-a", "2026-12-21-b"]);
    repo.markSeen(8, ["2026-12-21-b"]);
    expect([...repo.seenBatchIds(7)].sort()).toEqual(["2026-12-20-a", "2026-12-21-b"]);
    expect([...repo.seenBatchIds(8)]).toEqual(["2026-12-21-b"]);
    expect([...repo.seenBatchIds(9)]).toEqual([]);
  });

  it("idempotent: đánh dấu lại, id trùng trong mảng, mảng rỗng đều không lỗi, không thêm hàng", () => {
    repo.markSeen(7, ["2026-12-20-a", "2026-12-20-a"]);
    repo.markSeen(7, ["2026-12-20-a"]);
    repo.markSeen(7, []);
    expect(db.raw.prepare("SELECT user_id, batch_id FROM whats_new_seen").all()).toEqual([{ user_id: 7, batch_id: "2026-12-20-a" }]);
  });

  it("chạy trong UnitOfWork: lỗi sau khi ghi thì huỷ dấu", () => {
    const uow = new SqliteUnitOfWork(db);
    expect(() =>
      uow.run(() => {
        repo.markSeen(7, ["2026-12-20-a"]);
        throw new Error("huỷ");
      }),
    ).toThrow("huỷ");
    expect([...repo.seenBatchIds(7)]).toEqual([]);
    uow.run(() => repo.markSeen(7, ["2026-12-20-a"]));
    expect([...repo.seenBatchIds(7)]).toEqual(["2026-12-20-a"]);
  });

  it("port chỉ có seenBatchIds, markSeen (không đọc theo đợt, không liệt kê người)", () => {
    const methods = Object.getOwnPropertyNames(SqliteWhatsNewSeenRepository.prototype).filter((n) => n !== "constructor").sort();
    expect(methods).toEqual(["markSeen", "seenBatchIds"]);
  });

  it("bảng từ chối user_id ≤ 0", () => {
    expect(() => repo.markSeen(0, ["2026-12-20-a"])).toThrow();
  });

  it("clearAllTables (POST /__test__/reset) xoá mọi dấu (AC-12)", () => {
    repo.markSeen(7, ["2026-12-20-a"]);
    clearAllTables(db);
    expect([...repo.seenBatchIds(7)]).toEqual([]);
  });
});
