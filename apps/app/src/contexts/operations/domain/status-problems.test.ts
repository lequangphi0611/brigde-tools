import { describe, expect, it } from "vitest";
import type { EnvironmentReport, EnvironmentState } from "./environment-report.ts";
import { statusProblems, type StatusProblemsInput } from "./status-problems.ts";

const report = (over: Partial<EnvironmentReport> = {}): EnvironmentReport => ({
  checkedAt: "2026-12-01T03:00:00.000Z",
  github: { status: "ok", login: "u" },
  claudeCli: { status: "ok", version: "1" },
  ...over,
});
const done = (r: EnvironmentReport): EnvironmentState => ({ state: "done", last: r });
const base: StatusProblemsInput = { environment: { state: "never", last: null }, lastPoll: null, pollOverdue: false, pollConfigured: true, lastEngineRun: null };

describe("statusProblems (AC-24)", () => {
  it("chưa kiểm, chưa poll, chưa gọi Claude: không có vấn đề", () => {
    expect(statusProblems(base)).toEqual([]);
    expect(statusProblems({ ...base, environment: { state: "checking", last: null } })).toEqual([]);
  });

  it("github khi kiểm gh cuối fail; claude_cli khi kiểm Claude không ok", () => {
    expect(statusProblems({ ...base, environment: done(report({ github: { status: "fail", reason: "network" } })) })).toEqual(["github"]);
    for (const claudeCli of [
      { status: "config_problem", code: "config_missing" },
      { status: "not_runnable", reason: "timeout" },
    ] as const) {
      expect(statusProblems({ ...base, environment: done(report({ claudeCli })) })).toEqual(["claude_cli"]);
    }
    expect(statusProblems({ ...base, environment: done(report()) })).toEqual([]);
  });

  it("đang kiểm lại vẫn tính theo kết quả lần trước", () => {
    const last = report({ github: { status: "fail", reason: "network" } });
    expect(statusProblems({ ...base, environment: { state: "checking", last } })).toEqual(["github"]);
  });

  it("poll_failed khi chu kỳ cuối FAIL; poll_overdue chỉ khi không FAIL; cả hai thì chỉ poll_failed", () => {
    expect(statusProblems({ ...base, lastPoll: { status: "FAIL" } })).toEqual(["poll_failed"]);
    expect(statusProblems({ ...base, lastPoll: { status: "OK" }, pollOverdue: true })).toEqual(["poll_overdue"]);
    expect(statusProblems({ ...base, lastPoll: { status: "FAIL" }, pollOverdue: true })).toEqual(["poll_failed"]);
    expect(statusProblems({ ...base, lastPoll: { status: "PARTIAL" } })).toEqual([]);
    expect(statusProblems({ ...base, lastPoll: { status: "BASELINE" } })).toEqual([]);
  });

  it("engine_failed khi outcome khác ok và input_too_large", () => {
    expect(statusProblems({ ...base, lastEngineRun: { outcome: "timeout" } })).toEqual(["engine_failed"]);
    expect(statusProblems({ ...base, lastEngineRun: { outcome: "not_configured" } })).toEqual(["engine_failed"]);
    expect(statusProblems({ ...base, lastEngineRun: { outcome: "ok" } })).toEqual([]);
    expect(statusProblems({ ...base, lastEngineRun: { outcome: "input_too_large" } })).toEqual([]);
  });

  it("thứ tự cố định", () => {
    expect(
      statusProblems({
        environment: done(report({ github: { status: "fail", reason: "network" }, claudeCli: { status: "not_runnable", reason: "not_found" } })),
        lastPoll: { status: "FAIL" },
        pollOverdue: true,
        pollConfigured: true,
        lastEngineRun: { outcome: "process_failed" },
      }),
    ).toEqual(["github", "claude_cli", "poll_failed", "engine_failed"]);
  });
});

describe("022 AC-6 pollConfigured = false", () => {
  const off = { ...base, pollConfigured: false };
  it("bỏ poll_failed và poll_overdue", () => {
    expect(statusProblems({ ...off, lastPoll: { status: "FAIL" }, pollOverdue: true })).toEqual([]);
    expect(statusProblems({ ...off, pollOverdue: true })).toEqual([]);
  });
  it("github, claude_cli, engine_failed vẫn tính", () => {
    expect(
      statusProblems({
        ...off,
        lastPoll: { status: "FAIL" },
        environment: done(report({ github: { status: "fail", reason: "network" }, claudeCli: { status: "not_runnable", reason: "not_found" } })),
        lastEngineRun: { outcome: "timeout" },
      }),
    ).toEqual(["github", "claude_cli", "engine_failed"]);
  });
  it("pollConfigured = true: như 009", () => {
    expect(statusProblems({ ...base, lastPoll: { status: "FAIL" }, pollOverdue: true })).toEqual(["poll_failed"]);
  });
});
