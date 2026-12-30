import { describe, expect, it } from "vitest";
import { parseAutoLogDayResult } from "./day-result-api.ts";

const raw = { id: 7, date: "2026-12-29", outcome: "logged", dueAt: "2026-12-30T03:00:00.000Z", ranAt: "2026-12-30T03:00:05.000Z", late: false, loggedLines: 1, loggedMinutes: 240, leftLines: 0, uncertainLines: 0, checkLines: 0, missingMinutes: null, stopped: null };

describe("206 GET /auto-log/result", () => {
  it("GET /auto-log/result: null là không có; checks bắt buộc đúng dạng", () => {
    expect(parseAutoLogDayResult({ result: null })).toEqual({ result: null });
    const checks = [{ issueKey: "SM-2", checks: ["day", "author"] }];
    expect(parseAutoLogDayResult({ result: { ...raw, checks } })).toEqual({ result: { ...raw, undoneLines: 0, checks } });
    expect(parseAutoLogDayResult({ result: raw })).toBeNull();
    expect(parseAutoLogDayResult({ result: { ...raw, checks: [{ issueKey: "SM-2", checks: ["x"] }] } })).toBeNull();
    expect(parseAutoLogDayResult({})).toBeNull();
  });
});
