import { describe, expect, it } from "vitest";
import { parseWorklogReminder, saveTimesOutcomeOf } from "./api.ts";

const base = {
  today: "2026-12-11",
  now: "2026-12-11T03:00:00.000Z",
  times: ["09:00", "17:30"],
  due: { time: "09:00", at: "2026-12-11T02:00:00.000Z" },
  shortDays: { state: "ok", count: 25, from: "2026-11-01", to: "2026-12-10", readAt: "2026-12-11T03:00:00.000Z", refreshing: false },
};

describe("092 D-6 parseWorklogReminder", () => {
  it("đọc đủ trường, bỏ trường lạ", () => {
    expect(parseWorklogReminder({ ...base, extra: 1, shortDays: { ...base.shortDays, days: [] } })).toEqual(base);
  });
  it("due null, cửa sổ rỗng, các trạng thái bản đếm", () => {
    expect(parseWorklogReminder({ ...base, due: null })?.due).toBeNull();
    const empty = { state: "ok", count: 0, from: null, to: null, readAt: null, refreshing: false };
    expect(parseWorklogReminder({ ...base, shortDays: empty })?.shortDays).toEqual(empty);
    for (const state of ["counting", "unset", "not_connected", "needs_reentry"]) {
      expect(parseWorklogReminder({ ...base, shortDays: { state } })?.shortDays).toEqual({ state });
    }
    expect(parseWorklogReminder({ ...base, shortDays: { state: "error", kind: "too_many_issues", refreshing: true } })?.shortDays).toEqual({ state: "error", kind: "too_many_issues", refreshing: true });
  });
  it("sai dạng → null", () => {
    expect(parseWorklogReminder(null)).toBeNull();
    expect(parseWorklogReminder({ ...base, today: "11/12/2026" })).toBeNull();
    expect(parseWorklogReminder({ ...base, now: "x" })).toBeNull();
    expect(parseWorklogReminder({ ...base, times: ["9:00"] })).toBeNull();
    expect(parseWorklogReminder({ ...base, due: { time: "09:00" } })).toBeNull();
    expect(parseWorklogReminder({ ...base, shortDays: { state: "ok", count: -1, from: null, to: null, readAt: null, refreshing: false } })).toBeNull();
    expect(parseWorklogReminder({ ...base, shortDays: { state: "weird" } })).toBeNull();
    expect(parseWorklogReminder({ ...base, shortDays: { state: "error", refreshing: false } })).toBeNull();
  });
});

describe("092 AC-8 saveTimesOutcomeOf", () => {
  it("200 → danh sách server trả", () => {
    expect(saveTimesOutcomeOf({ status: 200, json: { times: ["09:00", "17:30"] } })).toEqual({ ok: true, times: ["09:00", "17:30"] });
    expect(saveTimesOutcomeOf({ status: 200, json: { times: [] } })).toEqual({ ok: true, times: [] });
  });
  it("mã lỗi của server", () => {
    expect(saveTimesOutcomeOf({ status: 400, json: { error: "duplicate_time" } })).toEqual({ ok: false, error: "duplicate_time" });
    expect(saveTimesOutcomeOf({ status: 400, json: { error: "too_many_times", max: 5 } })).toEqual({ ok: false, error: "too_many_times" });
    expect(saveTimesOutcomeOf({ status: 400, json: { error: "invalid_time", index: 0 } })).toEqual({ ok: false, error: "invalid_time" });
  });
  it("invalid_input, mã lạ, 5xx, mạng, thân hỏng → app_error", () => {
    expect(saveTimesOutcomeOf({ status: 400, json: { error: "invalid_input" } })).toEqual({ ok: false, error: "app_error" });
    expect(saveTimesOutcomeOf({ status: 403, json: { error: "forbidden" } })).toEqual({ ok: false, error: "app_error" });
    expect(saveTimesOutcomeOf({ status: 500, json: null })).toEqual({ ok: false, error: "app_error" });
    expect(saveTimesOutcomeOf(null)).toEqual({ ok: false, error: "app_error" });
    expect(saveTimesOutcomeOf({ status: 200, json: { times: ["9:00"] } })).toEqual({ ok: false, error: "app_error" });
  });
});

describe("206 autoLogResults trong GET /reminder", () => {
  const body = { today: "2026-12-30", now: "2026-12-30T03:00:00Z", times: [], due: null, shortDays: { state: "counting" } };
  const item = { id: 1, date: "2026-12-29", outcome: "logged", dueAt: body.now, ranAt: body.now, late: false, loggedLines: 3, loggedMinutes: 420, leftLines: 0, uncertainLines: 0, checkLines: 0, missingMinutes: null, stopped: null };

  it("vắng = rỗng; mục sai dạng bị bỏ, không làm hỏng phần nhắc", () => {
    expect(parseWorklogReminder(body)!.autoLogResults).toBeUndefined();
    expect(parseWorklogReminder({ ...body, autoLogResults: [item, { id: 2 }] })!.autoLogResults).toEqual([{ ...item, undoneLines: 0 }]);
  });
});
