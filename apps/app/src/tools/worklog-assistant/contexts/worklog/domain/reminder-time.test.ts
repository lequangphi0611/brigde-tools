import { afterEach, describe, expect, it } from "vitest";
import { dueReminderOf, MAX_REMINDER_TIMES, parseReminderTime, reminderTimesOf, type ReminderTime } from "./reminder-time.ts";

const ZONES = ["UTC", "Asia/Ho_Chi_Minh", "America/Los_Angeles", "Pacific/Kiritimati", "Pacific/Pago_Pago"];
const originalTz = process.env["TZ"];
afterEach(() => {
  if (originalTz === undefined) delete process.env["TZ"];
  else process.env["TZ"] = originalTz;
});
function inEveryZone(check: () => void) {
  for (const zone of ZONES) {
    process.env["TZ"] = zone;
    check();
  }
}
const t = (raw: string): ReminderTime => {
  const p = parseReminderTime(raw);
  if (p === null) throw new Error(raw);
  return p;
};

describe("parseReminderTime (092 D-2, AC-13)", () => {
  it.each(["00:00", "09:00", "17:30", "23:59", "12:05"])("%s hợp lệ", (raw) => expect(parseReminderTime(raw)).toBe(raw));
  it.each([["24:00"], ["9:00"], ["09:60"], [""], ["09:00:00"], [" 09:00"], ["09.00"], ["0900"], [900], [null], [undefined], [{}]])("%j không hợp lệ", (raw) =>
    expect(parseReminderTime(raw)).toBeNull(),
  );
});

describe("reminderTimesOf (092 D-2, AC-13)", () => {
  it("hợp lệ → sắp tăng dần; rỗng hợp lệ", () => {
    expect(reminderTimesOf(["17:30", "09:00"])).toEqual({ ok: true, times: ["09:00", "17:30"] });
    expect(reminderTimesOf([])).toEqual({ ok: true, times: [] });
    expect(reminderTimesOf(["23:59", "00:00", "12:00", "08:15", "08:05"])).toEqual({ ok: true, times: ["00:00", "08:05", "08:15", "12:00", "23:59"] });
  });
  it("sai dạng → invalid_time kèm vị trí của phần tử sai đầu tiên", () => {
    expect(reminderTimesOf(["25:00"])).toEqual({ ok: false, error: "invalid_time", index: 0 });
    expect(reminderTimesOf(["9:00"])).toEqual({ ok: false, error: "invalid_time", index: 0 });
    expect(reminderTimesOf(["08:00", "09:60"])).toEqual({ ok: false, error: "invalid_time", index: 1 });
    expect(reminderTimesOf(["08:00", 900, ""])).toEqual({ ok: false, error: "invalid_time", index: 1 });
    expect(reminderTimesOf([""])).toEqual({ ok: false, error: "invalid_time", index: 0 });
  });
  it("trùng → duplicate_time; 6 giờ → too_many_times (max 5)", () => {
    expect(reminderTimesOf(["09:00", "17:30", "09:00"])).toEqual({ ok: false, error: "duplicate_time" });
    expect(MAX_REMINDER_TIMES).toBe(5);
    expect(reminderTimesOf(["08:00", "09:00", "10:00", "11:00", "12:00", "13:00"])).toEqual({ ok: false, error: "too_many_times", max: 5 });
    expect(reminderTimesOf(["08:00", "09:00", "10:00", "11:00", "12:00"])).toMatchObject({ ok: true });
  });
});

describe("dueReminderOf (092 D-2, AC-13)", () => {
  const times = [t("09:00"), t("17:30")];
  it.each([
    ["07:30 VN, trước mốc đầu", "2026-12-11T00:30:00Z", null],
    ["đúng phút 09:00 VN", "2026-12-11T02:00:00Z", { time: "09:00", at: "2026-12-11T02:00:00.000Z" }],
    ["09:05 VN", "2026-12-11T02:05:00Z", { time: "09:00", at: "2026-12-11T02:00:00.000Z" }],
    ["17:29:59 VN, giữa hai mốc", "2026-12-11T10:29:59Z", { time: "09:00", at: "2026-12-11T02:00:00.000Z" }],
    ["17:31 VN", "2026-12-11T10:31:00Z", { time: "17:30", at: "2026-12-11T10:30:00.000Z" }],
    ["23:59 VN", "2026-12-11T16:59:00Z", { time: "17:30", at: "2026-12-11T10:30:00.000Z" }],
    ["00:00 VN ngày sau", "2026-12-11T17:00:00Z", null],
    ["08:00 VN thứ Bảy 12/12", "2026-12-12T01:00:00Z", null],
    ["09:01 VN ngày sau", "2026-12-12T02:01:00Z", { time: "09:00", at: "2026-12-12T02:00:00.000Z" }],
  ])("%s, mọi TZ", (_label, now, want) => {
    inEveryZone(() => expect(dueReminderOf(times, new Date(now))).toEqual(want));
  });
  it("không giờ nhắc → null; thứ tự danh sách không ảnh hưởng; 00:00 là mốc đầu ngày", () => {
    expect(dueReminderOf([], new Date("2026-12-11T10:31:00Z"))).toBeNull();
    expect(dueReminderOf([t("17:30"), t("09:00")], new Date("2026-12-11T10:31:00Z"))).toEqual({ time: "17:30", at: "2026-12-11T10:30:00.000Z" });
    expect(dueReminderOf([t("00:00")], new Date("2026-12-11T17:00:00Z"))).toEqual({ time: "00:00", at: "2026-12-11T17:00:00.000Z" });
  });
});
