import { describe, expect, it } from "vitest";
import { EnvironmentChecks } from "../contexts/operations/application/environment-checks.ts";
import { SettingPollRecordStore } from "../contexts/tracking/infrastructure/setting-poll-record-store.ts";
import { SettingEngineRunRecordStore } from "../contexts/translation/infrastructure/setting-engine-run-record-store.ts";
import { SqliteTranslationJobRepository } from "../contexts/translation/infrastructure/sqlite-translation-job-repository.ts";
import type { BackupStatus } from "../../../shared/infrastructure/backup/backup-status.ts";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteSettingStore } from "../../../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { GitHubFailure } from "../shared/ports/github-gateway.port.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { SCANNING } from "../contexts/tracking/domain/board-scan.ts";
import type { ActiveProject } from "../contexts/tracking/application/configured-projects.port.ts";
import type { TrackedProject } from "../contexts/tracking/domain/issue.ts";
import type { AiProviderCheck, AiProviderName } from "../contexts/operations/domain/environment-report.ts";
import { StatusQuery } from "./status.ts";

function setup(opts: { githubFails?: boolean; logFile?: string | null; build?: { version: string; commit: string | null }; configured?: boolean; boards?: readonly Partial<Pick<ActiveProject, "paused" | "resumedAt">>[]; tracked?: TrackedProject[]; push?: { connections: number; requestsPerSecond: number }; backup?: BackupStatus } = {}) {
  const db = openAppStorage({ path: ":memory:" });
  const settings = new SqliteSettingStore(db);
  const clock = new ControllableClock();
  clock.set("2026-12-01T03:00:00Z");
  const pollRecords = new SettingPollRecordStore(settings);
  const engineRuns = new SettingEngineRunRecordStore(settings);
  const jobs = new SqliteTranslationJobRepository(db);
  let probed = 0;
  const ai = { current: "claude-cli" as AiProviderName, check: { provider: "claude-cli" } as AiProviderCheck, reads: 0 };
  const environmentChecks = new EnvironmentChecks({
    github: { checkAccess: async () => (probed++, opts.githubFails ? Promise.reject(new GitHubFailure("network")) : { login: "fake-user" }) },
    claude: { check: async () => (probed++, { status: "ok", version: "1.0" } as const) },
    ai: { selected: () => ai.current, check: async () => (probed++, ai.check) },
    clock,
  });
  const query = new StatusQuery({
    environmentChecks, pollRecords, engineRuns, jobs, tracking: { listProjects: () => opts.tracked ?? [] }, configuredProjects: { list: () => (opts.configured === false ? [] : (opts.boards ?? [{}]).map((b, i) => ({ id: `org:o/${i + 1}`, seq: i + 1, owner: "o", ownerType: "org" as const, number: i + 1, statusField: "Status", closedStatuses: [], ...b }))) }, unitOfWork: new SqliteUnitOfWork(db), clock,
    pollIntervalMin: 5, ghHost: "ghes.example", claudeCliConfigPath: "/fake/config/claude-cli.local.json", logFile: opts.logFile ?? null, buildInfo: () => opts.build ?? { version: "dev", commit: null }, pushMetrics: () => opts.push ?? { connections: 0, requestsPerSecond: 0 }, backupStatus: () => opts.backup ?? null,
    aiProvider: () => (ai.reads++, ai.current),
  });
  return { query, pollRecords, engineRuns, environmentChecks, clock, probed: () => probed, jobs, ai };
}

describe("StatusQuery (009)", () => {
  it("trạng thái ban đầu: chưa kiểm, chưa poll, hàng đợi trống, không vấn đề", () => {
    const { query } = setup();
    expect(query.get()).toEqual({
      environment: {
        state: "never",
        checkedAt: null,
        ghHost: "ghes.example",
        github: null,
        claudeCli: null,
        claudeCliConfigPath: "/fake/config/claude-cli.local.json",
        aiProvider: "claude-cli",
        aiApi: null,
        aiCheckedProvider: null,
      },
      poll: { intervalMin: 5, last: null, lastSuccessAt: null, overdue: false, configured: true, projects: [] },
      queue: { queued: 0, running: 0, failed: 0, failedByReason: {} },
      lastEngineRun: null,
      problems: [],
      logFile: null,
      build: { version: "dev", commit: null },
      push: { connections: 0, requestsPerSecond: 0 },
      backup: null,
    });
    expect(query.summary()).toEqual({ problems: [] });
  });

  it("156 AC-11: sao lưu lỗi → view mang backup, get và summary cùng có backup_failed", () => {
    const backup = { reason: "low_disk", lastGoodAt: null, folder: "/data/backups" };
    const { query } = setup({ backup });
    expect(query.get().backup).toEqual(backup);
    expect(query.get().problems).toEqual(["backup_failed"]);
    expect(query.summary()).toEqual({ problems: ["backup_failed"] });
  });

  it("052 AC-12: push lấy từ pushMetrics, đọc mỗi lần", () => {
    let m = { connections: 1, requestsPerSecond: 0.1 };
    const { query } = setup({});
    expect(query.get().push).toEqual({ connections: 0, requestsPerSecond: 0 });
    const other = setup({ push: m });
    expect(other.query.get().push).toEqual({ connections: 1, requestsPerSecond: 0.1 });
    m = { connections: 2, requestsPerSecond: 3 };
  });

  it("020a AC-5: build lấy từ BuildInfo, đọc mỗi lần", () => {
    const { query } = setup({ build: { version: "20261203-101500", commit: null } });
    expect(query.get().build).toEqual({ version: "20261203-101500", commit: null });
  });

  it("đọc không bao giờ kích hoạt kiểm", () => {
    const s = setup();
    s.query.get();
    s.query.summary();
    expect(s.probed()).toBe(0);
  });

  it("ghép kết quả kiểm, poll, lần gọi Claude; problems của get = của summary", async () => {
    const s = setup({ githubFails: true, logFile: "/x/app.log" });
    await s.environmentChecks.run();
    s.pollRecords.record({ finishedAt: "2026-12-01T02:00:00.000Z", status: "OK" }, true); // 60 phút trước → trễ
    s.engineRuns.record({ at: "2026-12-01T02:59:00.000Z", outcome: "timeout" });
    const view = s.query.get();
    expect(view.environment).toMatchObject({ state: "done", checkedAt: "2026-12-01T03:00:00.000Z", github: { status: "fail", reason: "network" }, claudeCli: { status: "ok" } });
    expect(view.poll).toMatchObject({ last: { status: "OK" }, lastSuccessAt: "2026-12-01T02:00:00.000Z", overdue: true });
    expect(view.lastEngineRun).toEqual({ at: "2026-12-01T02:59:00.000Z", outcome: "timeout", provider: null });
    expect(view.problems).toEqual(["github", "poll_overdue", "engine_failed"]);
    expect(s.query.summary().problems).toEqual(view.problems);
    expect(view.logFile).toBe("/x/app.log");
  });

  it("116 A-3: lần chạy cuối lỗi key riêng của người yêu cầu → không engine_failed; lỗi key của app → engine_failed; view lastEngineRun không đổi hình", () => {
    const s = setup();
    s.engineRuns.record({ at: "2026-12-01T02:59:00.000Z", outcome: "key_rejected", provider: "anthropic-api", keySource: "user" });
    expect(s.query.get().problems).toEqual([]);
    expect(s.query.summary().problems).toEqual([]);
    expect(s.query.get().lastEngineRun).toEqual({ at: "2026-12-01T02:59:00.000Z", outcome: "key_rejected", provider: "anthropic-api" });
    s.engineRuns.record({ at: "2026-12-01T02:59:00.000Z", outcome: "key_rejected", provider: "anthropic-api", keySource: "app" });
    expect(s.query.summary().problems).toEqual(["engine_failed"]);
    s.engineRuns.record({ at: "2026-12-01T02:59:00.000Z", outcome: "key_unavailable", provider: "anthropic-api" });
    expect(s.query.summary().problems).toEqual([]);
  });

  it("chưa trễ khi đúng 3 × chu kỳ", () => {
    const s = setup();
    s.pollRecords.record({ finishedAt: "2026-12-01T02:45:00.000Z", status: "OK" }, true);
    expect(s.query.get().poll.overdue).toBe(false);
  });

  it("get() đọc clock đúng một lần để poll.overdue và problems nhất quán", () => {
    const s = setup();
    s.pollRecords.record({ finishedAt: "2026-12-01T02:00:00.000Z", status: "OK" }, true);
    let reads = 0;
    const now = s.clock.now.bind(s.clock);
    s.clock.now = () => (reads++, now());
    s.query.get();
    expect(reads).toBe(1);
  });
});

describe("StatusQuery với board tạm dừng quét (018 AC-11)", () => {
  const paused = { paused: true as const };
  const resumedAt = (at: string) => ({ resumedAt: at });
  const check = (boards: readonly Partial<ActiveProject>[], status: "OK" | "FAIL", finishedAt = "2026-11-20T02:00:00.000Z") => {
    const s = setup({ boards });
    s.pollRecords.record({ finishedAt, status, ...(status === "FAIL" ? { reason: "network" as const } : {}) }, status === "OK");
    const { problems, poll } = s.query.get();
    expect(s.query.summary()).toEqual({ problems });
    expect(poll).toMatchObject({ configured: true, last: { status } });
    return [problems, poll.overdue];
  };

  it("mọi board tạm dừng: không báo quét lỗi hay quét trễ; vẫn là đã có project", () => {
    expect(check([paused, paused], "FAIL")).toEqual([[], false]);
    expect(check([paused, paused], "OK")).toEqual([[], false]);
  });

  it("còn một board đang quét: cảnh báo như cũ", () => {
    expect(check([paused, {}], "FAIL")).toEqual([["poll_failed"], true]);
    expect(check([paused, {}], "OK")).toEqual([["poll_overdue"], true]);
    expect(check([resumedAt("2026-12-01T02:59:00.000Z"), {}], "OK")).toEqual([["poll_overdue"], true]);
  });

  it("vừa bấm quét lại sau khi dừng hết: bỏ qua bản ghi trước lúc dừng, tính trễ từ lúc bấm", () => {
    expect(check([paused, resumedAt("2026-12-01T02:59:00.000Z")], "FAIL")).toEqual([[], false]);
    expect(check([resumedAt("2026-12-01T02:30:00.000Z")], "OK")).toEqual([["poll_overdue"], true]);
    expect(check([resumedAt("2026-12-01T02:58:00.000Z")], "FAIL", "2026-12-01T02:59:00.000Z")).toEqual([["poll_failed"], false]);
  });

  it("nhiều board quét lại ở các lúc khác nhau: tính trễ từ lần bấm sớm nhất; một board đã xong, vòng chưa hết thì vẫn bỏ qua bản ghi cũ", () => {
    expect(check([resumedAt("2026-12-01T02:59:00.000Z"), resumedAt("2026-12-01T02:30:00.000Z")], "OK")).toEqual([["poll_overdue"], true]);
    expect(check([resumedAt("2026-12-01T02:58:00.000Z"), { ...resumedAt("2026-12-01T02:59:00.000Z"), catchingUp: true }], "FAIL")).toEqual([[], false]);
    expect(check([resumedAt("2026-11-01T02:00:00.000Z")], "OK")).toEqual([["poll_overdue"], true]);
  });
});

describe("StatusQuery chưa có project (022 AC-6)", () => {
  it("bản ghi FAIL cũ và trễ: configured=false, overdue=false, không vấn đề poll (get và summary)", () => {
    const s = setup({ configured: false });
    s.pollRecords.record({ finishedAt: "2026-11-20T02:00:00.000Z", status: "FAIL", reason: "network" }, false);
    const view = s.query.get();
    expect(view.poll.configured).toBe(false);
    expect(view.poll.overdue).toBe(false);
    expect(view.problems).toEqual([]);
    expect(s.query.summary()).toEqual({ problems: [] });
  });

  it("poll.projects: project đang theo dõi theo seq kèm bản ghi poll và title (013a)", () => {
    const base = { ownerType: "org" as const, baselinedAt: null, lastPolledAt: null, statusField: "Status", closedStatuses: [], source: "config" as const, removedAt: null, addedBy: null, restricted: false, scan: SCANNING };
    const tracked: TrackedProject[] = [
      { ...base, id: "org:fake/1", owner: "fake", number: 1, seq: 1, title: "Fake Project", lastPoll: { finishedAt: "2026-12-01T03:00:00.000Z", status: "OK" } },
      { ...base, id: "org:fake/2", owner: "fake", number: 2, seq: 2, title: null, lastPoll: null, scan: { state: "paused", pausedAt: "2026-11-30T03:00:00.000Z", pausedBy: 7, resumedAt: null } },
    ];
    const { query } = setup({ tracked });
    expect(query.get().poll.projects).toEqual([
      { seq: 1, title: "Fake Project", owner: "fake", ownerType: "org", number: 1, last: { finishedAt: "2026-12-01T03:00:00.000Z", status: "OK" }, scan: { state: "on", pausedAt: null } },
      { seq: 2, title: null, owner: "fake", ownerType: "org", number: 2, last: null, scan: { state: "paused", pausedAt: "2026-11-30T03:00:00.000Z" } },
    ]);
  });
});

describe("072 StatusQuery biết provider AI", () => {
  const TOKEN = "sk-test-0123456789abcdefWXYZ";
  const SECRET = /0123456789abcdef|WXYZ|litellm|corp-test|corp\/Fast|https:/;

  it("aiProvider đọc mỗi request (không gọi mạng, không kiểm); aiApi/aiCheckedProvider theo lần kiểm cuối", async () => {
    const s = setup();
    expect(s.query.get().environment).toMatchObject({ aiProvider: "claude-cli", aiApi: null, aiCheckedProvider: null });
    s.ai.current = "anthropic-api";
    expect(s.query.get().environment).toMatchObject({ aiProvider: "anthropic-api", aiApi: null, aiCheckedProvider: null });
    expect(s.query.environment()).toMatchObject({ aiProvider: "anthropic-api" });
    expect(s.probed()).toBe(0);

    s.ai.check = { provider: "anthropic-api", api: { status: "fail", result: "key_rejected", httpStatus: 401 } };
    await s.environmentChecks.run();
    const view = s.query.get();
    expect(view.environment).toMatchObject({ aiProvider: "anthropic-api", aiApi: { status: "fail", result: "key_rejected", httpStatus: 401 }, aiCheckedProvider: "anthropic-api" });
    expect(view.problems).toEqual(["ai_api"]);
    expect(s.query.summary()).toEqual({ problems: ["ai_api"] });

    // đổi provider sau lần kiểm: theo provider hiện tại, không ai_api, kết quả API cũ vẫn kèm aiCheckedProvider
    s.ai.current = "claude-cli";
    expect(s.query.get().environment).toMatchObject({ aiProvider: "claude-cli", aiCheckedProvider: "anthropic-api" });
    expect(s.query.summary()).toEqual({ problems: [] });

    s.ai.check = { provider: "claude-cli" };
    await s.environmentChecks.run();
    expect(s.query.get().environment).toMatchObject({ aiProvider: "claude-cli", aiApi: null, aiCheckedProvider: "claude-cli" });
  });

  it("get() đọc provider đúng một lần (view và problems nhất quán)", () => {
    const s = setup();
    s.ai.reads = 0;
    s.query.get();
    expect(s.ai.reads).toBe(1);
  });

  it("AC-14: lastEngineRun.provider từ bản ghi; bản ghi cũ → null", () => {
    const s = setup();
    s.engineRuns.record({ at: "2026-12-01T02:59:00.000Z", outcome: "ok", provider: "anthropic-api" });
    expect(s.query.get().lastEngineRun).toEqual({ at: "2026-12-01T02:59:00.000Z", outcome: "ok", provider: "anthropic-api" });
    s.engineRuns.record({ at: "2026-12-01T02:59:00.000Z", outcome: "timeout" });
    expect(s.query.get().lastEngineRun).toEqual({ at: "2026-12-01T02:59:00.000Z", outcome: "timeout", provider: null });
  });

  it("AC-9: view và summary chỉ mang mã (không token, URL, host, model)", async () => {
    const s = setup();
    s.ai.current = "anthropic-api";
    s.ai.check = { provider: "anthropic-api", api: { status: "fail", result: "unreachable", network: "tls_untrusted" } };
    await s.environmentChecks.run();
    const json = JSON.stringify([s.query.get(), s.query.summary(), s.query.environment()]);
    expect(json).not.toMatch(SECRET);
    expect(json).not.toContain(TOKEN);
  });
});
