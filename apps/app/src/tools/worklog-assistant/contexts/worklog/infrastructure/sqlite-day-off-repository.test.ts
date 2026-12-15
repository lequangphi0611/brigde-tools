import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { clearAllTables } from "../../../../../shared/testing/clear-storage.ts";
import type { VnDate } from "../domain/vn-date.ts";
import { SqliteDayOffRepository } from "./sqlite-day-off-repository.ts";

const T0 = "2026-12-11T03:00:00.000Z";
const T1 = "2026-12-11T04:00:00.000Z";
const d = (raw: string) => raw as VnDate;

describe("091 SqliteDayOffRepository (D-4, AC-17)", () => {
  let db: Database;
  let repo: SqliteDayOffRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteDayOffRepository(db);
  });

  it("listBetween theo người và khoảng, gồm cả hai đầu, tăng dần", () => {
    for (const day of ["2026-12-10", "2026-12-01", "2026-12-31", "2026-11-30", "2027-01-01"]) repo.mark(7, d(day), T0);
    repo.mark(8, d("2026-12-03"), T0);
    expect(repo.listBetween(7, d("2026-12-01"), d("2026-12-31"))).toEqual(["2026-12-01", "2026-12-10", "2026-12-31"]);
    expect(repo.listBetween(8, d("2026-12-01"), d("2026-12-31"))).toEqual(["2026-12-03"]);
    expect(repo.listBetween(9, d("2026-12-01"), d("2026-12-31"))).toEqual([]);
    expect(repo.listBetween(7, d("2026-12-02"), d("2026-12-09"))).toEqual([]);
  });

  it("mark lần hai không lỗi và giữ created_at đầu (từ Clock)", () => {
    repo.mark(7, d("2026-12-03"), T0);
    repo.mark(7, d("2026-12-03"), T1);
    expect(db.raw.prepare("SELECT user_id, day, created_at FROM worklog_day_off").all()).toEqual([{ user_id: 7, day: "2026-12-03", created_at: T0 }]);
  });

  it("unmark ngày chưa có không lỗi; unmark chỉ xoá ngày của người đó", () => {
    repo.unmark(7, d("2026-12-03"));
    repo.mark(7, d("2026-12-03"), T0);
    repo.mark(8, d("2026-12-03"), T0);
    repo.unmark(7, d("2026-12-03"));
    repo.unmark(7, d("2026-12-03"));
    expect(repo.listBetween(7, d("2026-12-01"), d("2026-12-31"))).toEqual([]);
    expect(repo.listBetween(8, d("2026-12-01"), d("2026-12-31"))).toEqual(["2026-12-03"]);
  });

  it("bảng từ chối user_id ≤ 0", () => {
    expect(() => repo.mark(0, d("2026-12-03"), T0)).toThrow();
  });

  it("clearAllTables (POST /__test__/reset) xoá mọi ngày nghỉ (AC-20)", () => {
    repo.mark(7, d("2026-12-03"), T0);
    clearAllTables(db);
    expect(repo.listBetween(7, d("2026-12-01"), d("2026-12-31"))).toEqual([]);
  });
});
