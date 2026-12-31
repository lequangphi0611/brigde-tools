import { describe, expect, it } from "vitest";
import type { DayRead } from "./api.ts";
import { withoutWorklogs } from "./without-worklogs.ts";

const read: DayRead = {
  kind: "ok",
  day: {
    date: "2026-12-29",
    today: "2026-12-29",
    readAt: "",
    readTime: "10:00",
    totalSeconds: 9000,
    worklogs: ["1", "2"].map((id) => ({ id, issueKey: "SM-1", issueSummary: null, startedAt: "", startTime: "09:00", timeSpentSeconds: id === "1" ? 5400 : 3600, issueUrl: "https://j" })),
  },
};

describe("withoutWorklogs (204)", () => {
  it("bỏ dòng và trừ tổng", () => {
    const next = withoutWorklogs(read, ["1"]);
    expect(next?.kind === "ok" && [next.day.totalSeconds, next.day.worklogs.map((w) => w.id)]).toEqual([3600, ["2"]]);
  });

  it("không có gì để bỏ thì giữ nguyên bản đọc", () => {
    expect(withoutWorklogs(read, ["9"])).toBe(read);
    expect(withoutWorklogs({ kind: "invalid_date" }, ["1"])).toEqual({ kind: "invalid_date" });
    expect(withoutWorklogs(undefined, ["1"])).toBeUndefined();
  });
});
