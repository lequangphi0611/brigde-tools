import { afterEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { ReminderTime } from "../domain/reminder-time.ts";
import { SqliteReminderTimeRepository } from "../infrastructure/sqlite-reminder-time-repository.ts";
import type { AutoLogResultDto } from "./auto-log-results.ts";
import type { ShortDayStatus } from "./short-day-tracker.ts";
import { ReadWorklogReminder, SetReminderTimes } from "./worklog-reminder.ts";

const MAI = 7;
const AN = 8;

const originalTz = process.env["TZ"];
afterEach(() => {
  if (originalTz === undefined) delete process.env["TZ"];
  else process.env["TZ"] = originalTz;
});

function setup(status: ShortDayStatus = { state: "counting" }, results: readonly AutoLogResultDto[] = []) {
  const db = openAppStorage({ path: ":memory:" });
  const times = new SqliteReminderTimeRepository(db);
  const clock = new ControllableClock();
  const asked: number[] = [];
  const read = new ReadWorklogReminder({ clock, times, shortDays: { statusOf: (userId) => (asked.push(userId), status) }, autoLog: { unseen: () => [...results] } });
  const set = new SetReminderTimes({ clock, times });
  return { db, times, clock, asked, read, set };
}

describe("SetReminderTimes (092 D-5, AC-15)", () => {
  it("thay toàn bộ danh sách của chính người gọi, trả danh sách tăng dần; created_at từ Clock", () => {
    const s = setup();
    s.clock.set("2026-12-11T03:00:00Z");
    expect(s.set.set(MAI, ["17:30"])).toEqual({ ok: true, times: ["17:30"] });
    expect(s.set.set(MAI, ["17:30", "09:00"])).toEqual({ ok: true, times: ["09:00", "17:30"] });
    expect(s.set.set(AN, ["07:45"])).toEqual({ ok: true, times: ["07:45"] });
    expect(s.times.listOf(MAI)).toEqual(["09:00", "17:30"]);
    expect(s.db.raw.prepare("SELECT DISTINCT created_at FROM worklog_reminder_time").all()).toEqual([{ created_at: "2026-12-11T03:00:00.000Z" }]);
    expect(s.set.set(MAI, [])).toEqual({ ok: true, times: [] });
    expect(s.times.listOf(MAI)).toEqual([]);
    expect(s.times.listOf(AN)).toEqual(["07:45"]);
  });

  it("lỗi có mã như D-2; danh sách đã lưu không đổi", () => {
    const s = setup();
    s.set.set(MAI, ["09:00"]);
    expect(s.set.set(MAI, ["09:00", "09:00"])).toEqual({ ok: false, error: "duplicate_time" });
    expect(s.set.set(MAI, ["25:00"])).toEqual({ ok: false, error: "invalid_time", index: 0 });
    expect(s.set.set(MAI, ["08:00", "09:60"])).toEqual({ ok: false, error: "invalid_time", index: 1 });
    expect(s.set.set(MAI, ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00"])).toEqual({ ok: false, error: "too_many_times", max: 5 });
    expect(s.times.listOf(MAI)).toEqual(["09:00"]);
  });
});

describe("ReadWorklogReminder (092 D-5, D-6, AC-15)", () => {
  it("today/now từ Clock, times của chính người gọi, due theo giờ VN, shortDays của tracker; mọi TZ", () => {
    for (const zone of ["UTC", "Asia/Ho_Chi_Minh", "America/Los_Angeles"]) {
      process.env["TZ"] = zone;
      const status: ShortDayStatus = { state: "ok", count: 25, from: "2026-11-01" as never, to: "2026-12-10" as never, readAt: "2026-12-11T03:00:00.000Z", refreshing: false };
      const s = setup(status);
      s.set.set(MAI, ["17:30", "09:00"]);
      s.set.set(AN, ["07:45"]);
      s.clock.set("2026-12-11T00:30:00Z");
      expect(s.read.read(MAI)).toEqual({ today: "2026-12-11", now: "2026-12-11T00:30:00.000Z", times: ["09:00", "17:30"], due: null, shortDays: status });
      s.clock.set("2026-12-11T02:05:00Z");
      expect(s.read.read(MAI).due).toEqual({ time: "09:00" as ReminderTime, at: "2026-12-11T02:00:00.000Z" });
      s.clock.set("2026-12-11T10:31:00Z");
      expect(s.read.read(MAI).due).toEqual({ time: "17:30", at: "2026-12-11T10:30:00.000Z" });
      s.clock.set("2026-12-11T17:00:00Z");
      expect(s.read.read(MAI)).toMatchObject({ today: "2026-12-12", due: null });
      expect(s.read.read(AN).times).toEqual(["07:45"]);
      expect(s.asked).toEqual([MAI, MAI, MAI, MAI, AN]);
    }
  });

  it("không giờ nhắc → times [] và due null; DTO đúng các khoá D-6", () => {
    const s = setup({ state: "not_connected" });
    const dto = s.read.read(MAI);
    expect(Object.keys(dto).sort()).toEqual(["due", "now", "shortDays", "times", "today"]);
    expect(dto).toMatchObject({ times: [], due: null, shortDays: { state: "not_connected" } });
  });
});

describe("ReadWorklogReminder (206 AC-11)", () => {
  it("có kết quả tự log chưa đóng thì kèm theo; không có thì vắng khoá", () => {
    const result = { id: 1, date: "2026-12-29", outcome: "logged" } as unknown as AutoLogResultDto;
    expect("autoLogResults" in setup().read.read(MAI)).toBe(false);
    expect(setup({ state: "counting" }, [result]).read.read(MAI).autoLogResults).toEqual([result]);
  });
});
