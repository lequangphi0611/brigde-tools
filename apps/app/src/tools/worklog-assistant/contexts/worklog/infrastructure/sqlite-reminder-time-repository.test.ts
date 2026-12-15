import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { clearAllTables } from "../../../../../shared/testing/clear-storage.ts";
import type { ReminderTime } from "../domain/reminder-time.ts";
import { SqliteReminderTimeRepository } from "./sqlite-reminder-time-repository.ts";

const T0 = "2026-12-11T03:00:00.000Z";
const T1 = "2026-12-11T04:00:00.000Z";
const t = (raw: string) => raw as ReminderTime;

describe("092 SqliteReminderTimeRepository (D-5, AC-15)", () => {
  let db: Database;
  let repo: SqliteReminderTimeRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteReminderTimeRepository(db);
  });

  it("listOf tăng dần theo người; chưa có → []", () => {
    repo.replace(7, [t("17:30"), t("09:00")], T0);
    repo.replace(8, [t("07:45")], T0);
    expect(repo.listOf(7)).toEqual(["09:00", "17:30"]);
    expect(repo.listOf(8)).toEqual(["07:45"]);
    expect(repo.listOf(9)).toEqual([]);
  });

  it("replace thay toàn bộ danh sách của chính người đó, created_at từ Clock; rỗng → xoá hết", () => {
    repo.replace(7, [t("09:00"), t("17:30")], T0);
    repo.replace(8, [t("09:00")], T0);
    repo.replace(7, [t("17:30"), t("12:00")], T1);
    expect(db.raw.prepare("SELECT user_id, time, created_at FROM worklog_reminder_time WHERE user_id = 7 ORDER BY time").all()).toEqual([
      { user_id: 7, time: "12:00", created_at: T1 },
      { user_id: 7, time: "17:30", created_at: T1 },
    ]);
    repo.replace(7, [], T1);
    expect(repo.listOf(7)).toEqual([]);
    expect(repo.listOf(8)).toEqual(["09:00"]);
  });

  it("replace trong một transaction: lỗi giữa chừng (giờ trùng) không đổi danh sách cũ", () => {
    repo.replace(7, [t("09:00")], T0);
    expect(() => repo.replace(7, [t("10:00"), t("10:00")], T1)).toThrow();
    expect(repo.listOf(7)).toEqual(["09:00"]);
  });

  it("bảng từ chối user_id ≤ 0", () => {
    expect(() => repo.replace(0, [t("09:00")], T0)).toThrow();
  });

  it("clearAllTables (POST /__test__/reset) xoá mọi giờ nhắc (AC-18)", () => {
    repo.replace(7, [t("09:00")], T0);
    clearAllTables(db);
    expect(repo.listOf(7)).toEqual([]);
  });
});
