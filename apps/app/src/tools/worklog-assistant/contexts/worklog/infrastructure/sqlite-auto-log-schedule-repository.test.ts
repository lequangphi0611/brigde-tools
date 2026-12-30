import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { clearAllTables } from "../../../../../shared/testing/clear-storage.ts";
import { DEFAULT_AUTO_LOG_DAYS, type AutoLogSchedule } from "../domain/auto-log-schedule.ts";
import type { ReminderTime } from "../domain/reminder-time.ts";
import { SqliteAutoLogScheduleRepository } from "./sqlite-auto-log-schedule-repository.ts";

const T0 = "2026-12-29T07:00:00.000Z";
const T1 = "2026-12-29T08:00:00.000Z";
const NONE = { schedule: null, everEnabled: false, hintDismissed: false };
const S: AutoLogSchedule = { enabled: true, days: [...DEFAULT_AUTO_LOG_DAYS, { weekday: 6, time: "18:00" as ReminderTime, when: "same_day" }], thresholdMinutes: 420 };

describe("205 SqliteAutoLogScheduleRepository", () => {
  let db: Database;
  let repo: SqliteAutoLogScheduleRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteAutoLogScheduleRepository(db);
  });

  it("chưa lưu → rỗng; lưu rồi đọc lại đủ, theo từng người; lưu lại thay toàn bộ", () => {
    expect(repo.of(7)).toEqual(NONE);
    repo.save(7, S, T0);
    expect(repo.of(7)).toEqual({ schedule: S, everEnabled: true, hintDismissed: false });
    expect(repo.of(8)).toEqual(NONE);
    const fewer = { ...S, days: S.days.slice(0, 1) };
    repo.save(7, fewer, T1);
    expect(repo.of(7).schedule).toEqual(fewer);
  });

  it("tắt giữ nguyên giờ và ngưỡng, vẫn nhớ đã từng bật; chưa lưu mà tắt → không gì", () => {
    repo.turnOff(7, T0);
    expect(repo.of(7)).toEqual(NONE);
    repo.save(7, S, T0);
    repo.turnOff(7, T1);
    expect(repo.of(7)).toEqual({ schedule: { ...S, enabled: false }, everEnabled: true, hintDismissed: false });
    expect(db.raw.prepare("SELECT first_enabled_at, updated_at FROM worklog_auto_log_schedule").all()).toEqual([{ first_enabled_at: T0, updated_at: T1 }]);
  });

  it("lưu khi đang tắt không tính là đã từng bật", () => {
    repo.save(7, { ...S, enabled: false }, T0);
    expect(repo.of(7).everEnabled).toBe(false);
  });

  it("bỏ gợi ý: có cả khi chưa lưu lịch, không tạo lịch; lưu lịch sau đó không mất dấu", () => {
    repo.dismissHint(7, T0);
    repo.dismissHint(7, T1);
    expect(repo.of(7)).toEqual({ ...NONE, hintDismissed: true });
    repo.save(7, S, T1);
    expect(repo.of(7)).toEqual({ schedule: S, everEnabled: true, hintDismissed: true });
  });

  it("/__test__/reset xoá cả hai bảng", () => {
    repo.save(7, S, T0);
    clearAllTables(db);
    expect(repo.of(7)).toEqual(NONE);
  });
});
