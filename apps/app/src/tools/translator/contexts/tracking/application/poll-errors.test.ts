import { describe, expect, it } from "vitest";
import { pollErrorOf } from "./poll-errors.ts";
import type { PollReport, PollStats } from "./poll-report.ts";

const base = { tool: "translator", source: "poll", userId: null };
const stats = {} as PollStats;

describe("pollErrorOf (221)", () => {
  it.each<[PollReport, object | null]>([
    [{ status: "OK", stats, ms: 1 }, null],
    [{ status: "BASELINE", stats, ms: 1 }, null],
    [{ status: "SKIP", reason: "removed", ms: 1 }, null],
    [{ status: "FAIL", cause: { type: "github", reason: "timeout" } }, { ...base, kind: "external", code: "github_failed", detail: "timeout" }],
    [{ status: "FAIL", cause: { type: "storage", sqliteCode: 5 } }, { ...base, kind: "system", code: "poll_failed", detail: "storage" }],
    [{ status: "FAIL", cause: { type: "internal" } }, { ...base, kind: "system", code: "poll_failed", detail: "internal" }],
    // Phần không ghi được là do app, GitHub đã trả lời.
    [{ status: "PARTIAL", stats, ms: 1 }, { ...base, kind: "system", code: "poll_partial" }],
  ])("%j", (report, expected) => expect(pollErrorOf(report)).toEqual(expected));
});
