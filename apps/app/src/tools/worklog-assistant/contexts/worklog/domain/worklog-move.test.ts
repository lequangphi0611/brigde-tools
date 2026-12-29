import { describe, expect, it } from "vitest";
import type { VnDate } from "./vn-date.ts";
import { movedChecksOf, movedStartedOf, worklogDateOf } from "./worklog-move.ts";

const d = (s: string) => s as VnDate;

describe("204 movedStartedOf: đổi ngày, giữ nguyên giờ VN", () => {
  it.each([
    ["2026-12-29T02:00:00.000Z", "2026-12-29", "2026-12-28", "2026-12-28T09:00:00.000+0700"],
    // 00:10 và 23:50 giờ VN: ngày UTC khác ngày VN, vẫn đúng ngày đích.
    ["2026-12-28T17:10:00.000Z", "2026-12-29", "2026-12-28", "2026-12-28T00:10:00.000+0700"],
    ["2026-12-29T16:50:30.123Z", "2026-12-29", "2026-12-31", "2026-12-31T23:50:30.123+0700"],
    // qua tháng, qua năm, 29/02
    ["2027-01-01T03:15:00.000Z", "2027-01-01", "2026-12-31", "2026-12-31T10:15:00.000+0700"],
    ["2028-03-01T03:15:00.000Z", "2028-03-01", "2028-02-29", "2028-02-29T10:15:00.000+0700"],
  ])("%s: %s → %s", (startedAt, from, to, expected) => {
    const started = movedStartedOf(startedAt, d(from), d(to));
    expect(started).toBe(expected);
    expect(worklogDateOf({ startedAt: new Date(started).toISOString() })).toBe(to);
  });
});

describe("204 movedChecksOf", () => {
  const before = { timeSpentSeconds: 3600, comment: "a" };
  it("không đổi → rỗng; khác giờ, khác hay mất mô tả → cảnh báo", () => {
    expect(movedChecksOf(before, before)).toEqual([]);
    expect(movedChecksOf(before, { timeSpentSeconds: 60, comment: "a" })).toEqual(["check_time"]);
    expect(movedChecksOf(before, { timeSpentSeconds: 60, comment: null })).toEqual(["check_time", "check_description"]);
  });
});
