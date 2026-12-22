import { describe, expect, it } from "vitest";
import { formatPollIdleLine, formatPollLine } from "./poll-line.ts";
import type { PollStats } from "./poll-report.ts";

const stats = (over: Partial<PollStats> = {}): PollStats => ({
  issues: 286, closed: 263, skipped: { pullRequest: 0, draftIssue: 0, inaccessible: 0 }, pages: 3, subIssuePages: 0,
  details: 2, missing: 0, newIssues: 1, newComments: 1, edited: 0, closedChanged: 1, failed: 0, ...over,
});

describe("AC-27 formatPollLine", () => {
  it("BASELINE", () => {
    expect(formatPollLine({ status: "BASELINE", stats: stats(), ms: 1900 })).toBe(
      "[poll] BASELINE issues=286 closed=263 skipped=pr:0,draft:0,noaccess:0 pages=3 subPages=0 ms=1900",
    );
  });
  it("OK", () => {
    expect(formatPollLine({ status: "OK", stats: stats(), ms: 2600 })).toBe(
      "[poll] OK issues=286 closed=263 details=2 missing=0 new=1 newComments=1 edited=0 closedChanged=1 failed=0 pages=3 subPages=0 ms=2600",
    );
  });
  it("PARTIAL và warn", () => {
    expect(formatPollLine({ status: "PARTIAL", stats: stats({ failed: 1, newIssues: 0, closedChanged: 0 }), warn: "status_field_missing", ms: 2500 })).toBe(
      "[poll] PARTIAL issues=286 closed=263 details=2 missing=0 new=0 newComments=1 edited=0 closedChanged=0 failed=1 pages=3 subPages=0 warn=status_field_missing ms=2500",
    );
  });
  it("FAIL các loại", () => {
    expect(formatPollLine({ status: "FAIL", cause: { type: "github", reason: "not_authenticated" }, ms: 800 })).toBe("[poll] FAIL github:not_authenticated ms=800");
    expect(formatPollLine({ status: "FAIL", cause: { type: "storage", sqliteCode: 5 } })).toBe("[poll] FAIL storage sqlite=5");
    expect(formatPollLine({ status: "FAIL", cause: { type: "storage" } })).toBe("[poll] FAIL storage");
    expect(formatPollLine({ status: "FAIL", cause: { type: "internal" } })).toBe("[poll] FAIL internal");
  });
});

describe("013a AC-7 project=<seq>", () => {
  it("ngay sau trạng thái, phần còn lại như 005b", () => {
    expect(formatPollLine({ status: "BASELINE", stats: stats(), ms: 1900 }, 2)).toBe(
      "[poll] BASELINE project=2 issues=286 closed=263 skipped=pr:0,draft:0,noaccess:0 pages=3 subPages=0 ms=1900",
    );
    expect(formatPollLine({ status: "OK", stats: stats(), ms: 5 }, 2)).toMatch(/^\[poll\] OK project=2 issues=286 /);
    expect(formatPollLine({ status: "PARTIAL", stats: stats({ failed: 1 }), ms: 5 }, 2)).toMatch(/^\[poll\] PARTIAL project=2 /);
    expect(formatPollLine({ status: "FAIL", cause: { type: "github", reason: "network" }, ms: 12 }, 2)).toBe("[poll] FAIL project=2 github:network ms=12");
    expect(formatPollLine({ status: "FAIL", cause: { type: "storage", sqliteCode: 5 } }, 2)).toBe("[poll] FAIL project=2 storage sqlite=5");
    expect(formatPollLine({ status: "FAIL", cause: { type: "storage" } }, 2)).toBe("[poll] FAIL project=2 storage");
    expect(formatPollLine({ status: "FAIL", cause: { type: "internal" } }, 2)).toBe("[poll] FAIL project=2 internal");
  });
  it("không chứa owner, số project, title, node id", () => {
    const line = formatPollLine({ status: "OK", stats: stats(), ms: 1 }, 7);
    expect(line).not.toMatch(/acme|secret|title|node/i);
  });
});

describe("022 AC-5 formatPollIdleLine", () => {
  it("đúng một dòng cố định", () => {
    expect(formatPollIdleLine()).toBe("[poll] IDLE no_project");
  });
});

describe("120a AC-12/AC-15 [poll] SKIP", () => {
  it("chu kỳ bỏ qua vì project đã gỡ: một dòng cố định, không ms", () => {
    expect(formatPollLine({ status: "SKIP", reason: "removed", ms: 12 }, 2)).toBe("[poll] SKIP project=2 reason=removed");
  });
});

describe("054a AC-14 subPages", () => {
  it("subPages=<n> ngay sau pages= ở BASELINE, OK, PARTIAL; 0 khi không cha nào > 50 con", () => {
    expect(formatPollLine({ status: "BASELINE", stats: stats({ subIssuePages: 2 }), ms: 1 })).toContain(" pages=3 subPages=2 ms=1");
    expect(formatPollLine({ status: "OK", stats: stats({ subIssuePages: 1 }), ms: 1 })).toContain(" pages=3 subPages=1 ms=1");
    expect(formatPollLine({ status: "PARTIAL", stats: stats({ failed: 1 }), ms: 1 })).toContain(" pages=3 subPages=0 ms=1");
  });
});
