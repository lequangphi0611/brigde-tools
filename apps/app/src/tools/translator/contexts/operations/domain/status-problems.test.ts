import { describe, expect, it } from "vitest";
import type { AiApiCheck, EnvironmentReport, EnvironmentState } from "./environment-report.ts";
import { statusProblems, type StatusProblemsInput } from "./status-problems.ts";

const report = (over: Partial<EnvironmentReport> = {}): EnvironmentReport => ({
  checkedAt: "2026-12-01T03:00:00.000Z",
  github: { status: "ok", login: "u" },
  claudeCli: { status: "ok", version: "1" },
  ai: { provider: "claude-cli" },
  ...over,
});
const done = (r: EnvironmentReport): EnvironmentState => ({ state: "done", last: r });
const base: StatusProblemsInput = { environment: { state: "never", last: null }, aiProvider: "claude-cli", lastPoll: null, pollOverdue: false, pollConfigured: true, lastEngineRun: null, backupFailed: false };

describe("statusProblems (AC-24)", () => {
  it("chưa kiểm, chưa poll, chưa gọi Claude: không có vấn đề", () => {
    expect(statusProblems(base)).toEqual([]);
    expect(statusProblems({ ...base, environment: { state: "checking", last: null } })).toEqual([]);
  });

  it("156 AC-11: backup_failed khi lần sao lưu gần nhất lỗi, đứng cuối", () => {
    expect(statusProblems({ ...base, backupFailed: true })).toEqual(["backup_failed"]);
    expect(statusProblems({ ...base, backupFailed: true, lastPoll: { status: "FAIL" } })).toEqual(["poll_failed", "backup_failed"]);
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
    expect(statusProblems({ ...base, lastEngineRun: { outcome: "output_too_large" } })).toEqual([]);
  });

  it("116: lỗi key của chính người yêu cầu (key riêng user, hoặc key_unavailable) không phải engine_failed; lỗi key của app vẫn là", () => {
    for (const outcome of ["key_rejected", "rate_limited"]) {
      expect(statusProblems({ ...base, lastEngineRun: { outcome, keySource: "user" } })).toEqual([]);
      expect(statusProblems({ ...base, lastEngineRun: { outcome, keySource: "app" } })).toEqual(["engine_failed"]);
      // Bản ghi không có nguồn key (trước 116): coi như key của app.
      expect(statusProblems({ ...base, lastEngineRun: { outcome } })).toEqual(["engine_failed"]);
    }
    expect(statusProblems({ ...base, lastEngineRun: { outcome: "key_unavailable" } })).toEqual([]);
    // Lỗi dịch thường bằng key riêng vẫn là engine_failed (như trước 116).
    expect(statusProblems({ ...base, lastEngineRun: { outcome: "timeout", keySource: "user" } })).toEqual(["engine_failed"]);
  });

  it("thứ tự cố định", () => {
    expect(
      statusProblems({
        environment: done(report({ github: { status: "fail", reason: "network" }, claudeCli: { status: "not_runnable", reason: "not_found" } })),
        aiProvider: "claude-cli",
        lastPoll: { status: "FAIL" },
        pollOverdue: true,
        pollConfigured: true,
        lastEngineRun: { outcome: "process_failed" },
        backupFailed: false,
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

describe("072 AC-10 statusProblems theo provider", () => {
  const apiOk: AiApiCheck = { status: "ok", modelListed: true };
  const apiFails: AiApiCheck[] = [
    { status: "not_configured", reason: "base_url_needs_reentry" },
    { status: "fail", result: "key_rejected", httpStatus: 401 },
    { status: "fail", result: "access_denied", httpStatus: 403 },
    { status: "fail", result: "bad_response" },
    { status: "fail", result: "unreachable", network: "tls_untrusted" },
  ];
  const checkedApi = (api: AiApiCheck, over: Partial<EnvironmentReport> = {}) => done(report({ ai: { provider: "anthropic-api", api }, ...over }));
  const usingApi = { ...base, aiProvider: "anthropic-api" } as const;

  it("provider hiện tại và lần kiểm cuối đều anthropic-api, api ≠ ok → ai_api", () => {
    for (const api of apiFails) expect(statusProblems({ ...usingApi, environment: checkedApi(api) }), JSON.stringify(api)).toEqual(["ai_api"]);
  });

  it("api ok (kể cả modelListed false) → không ai_api", () => {
    expect(statusProblems({ ...usingApi, environment: checkedApi(apiOk) })).toEqual([]);
    expect(statusProblems({ ...usingApi, environment: checkedApi({ status: "ok", modelListed: false }) })).toEqual([]);
  });

  it("provider hiện tại anthropic-api nhưng lần kiểm cuối là claude-cli hoặc chưa kiểm → không ai_api", () => {
    expect(statusProblems({ ...usingApi, environment: done(report({ ai: { provider: "claude-cli" } })) })).toEqual([]);
    expect(statusProblems(usingApi)).toEqual([]);
    expect(statusProblems({ ...usingApi, environment: { state: "checking", last: null } })).toEqual([]);
  });

  it("đang kiểm lại vẫn tính theo kết quả API của lần trước", () => {
    const last = report({ ai: { provider: "anthropic-api", api: apiFails[1]! } });
    expect(statusProblems({ ...usingApi, environment: { state: "checking", last } })).toEqual(["ai_api"]);
  });

  it("provider hiện tại claude-cli → không bao giờ ai_api, kể cả lần kiểm cuối là anthropic-api lỗi", () => {
    for (const api of apiFails) expect(statusProblems({ ...base, environment: checkedApi(api) })).toEqual([]);
  });

  it("claude_cli: provider claude-cli → mọi claudeCli ≠ ok; provider anthropic-api → chỉ config_problem", () => {
    const notRunnable = { status: "not_runnable", reason: "not_found" } as const;
    const configProblem = { status: "config_problem", code: "config_missing" } as const;
    expect(statusProblems({ ...base, environment: done(report({ claudeCli: notRunnable })) })).toEqual(["claude_cli"]);
    expect(statusProblems({ ...base, environment: done(report({ claudeCli: configProblem })) })).toEqual(["claude_cli"]);
    expect(statusProblems({ ...usingApi, environment: checkedApi(apiOk, { claudeCli: notRunnable }) })).toEqual([]);
    expect(statusProblems({ ...usingApi, environment: checkedApi(apiOk, { claudeCli: { status: "not_runnable", reason: "timeout" } }) })).toEqual([]);
    expect(statusProblems({ ...usingApi, environment: checkedApi(apiOk, { claudeCli: configProblem }) })).toEqual(["claude_cli"]);
  });

  it("thứ tự github, claude_cli, ai_api, poll_*, engine_failed; không trùng", () => {
    const all = statusProblems({
      environment: checkedApi(apiFails[0]!, { github: { status: "fail", reason: "network" }, claudeCli: { status: "config_problem", code: "config_invalid" } }),
      aiProvider: "anthropic-api",
      lastPoll: { status: "OK" },
      pollOverdue: true,
      pollConfigured: true,
      lastEngineRun: { outcome: "process_failed" },
      backupFailed: false,
    });
    expect(all).toEqual(["github", "claude_cli", "ai_api", "poll_overdue", "engine_failed"]);
    expect(new Set(all).size).toBe(all.length);
  });
});
