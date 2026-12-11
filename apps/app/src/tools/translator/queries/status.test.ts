import { describe, expect, it } from "vitest";
import { EnvironmentChecks } from "../contexts/operations/application/environment-checks.ts";
import { SettingPollRecordStore } from "../contexts/tracking/infrastructure/setting-poll-record-store.ts";
import { SettingEngineRunRecordStore } from "../contexts/translation/infrastructure/setting-engine-run-record-store.ts";
import { SqliteTranslationJobRepository } from "../contexts/translation/infrastructure/sqlite-translation-job-repository.ts";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteSettingStore } from "../../../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { GitHubFailure } from "../shared/ports/github-gateway.port.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import type { TrackedProject } from "../contexts/tracking/domain/issue.ts";
import { StatusQuery } from "./status.ts";

function setup(opts: { githubFails?: boolean; logFile?: string | null; build?: { version: string; commit: string | null }; configured?: boolean; tracked?: TrackedProject[]; push?: { connections: number; requestsPerSecond: number } } = {}) {
  const db = openAppStorage({ path: ":memory:" });
  const settings = new SqliteSettingStore(db);
  const clock = new ControllableClock();
  clock.set("2026-12-01T03:00:00Z");
  const pollRecords = new SettingPollRecordStore(settings);
  const engineRuns = new SettingEngineRunRecordStore(settings);
  const jobs = new SqliteTranslationJobRepository(db);
  let probed = 0;
  const environmentChecks = new EnvironmentChecks({
    github: { checkAccess: async () => (probed++, opts.githubFails ? Promise.reject(new GitHubFailure("network")) : { login: "fake-user" }) },
    claude: { check: async () => (probed++, { status: "ok", version: "1.0" } as const) },
    ai: { selected: () => "claude-cli", check: async () => (probed++, { provider: "claude-cli" } as const) },
    clock,
  });
  const query = new StatusQuery({
    environmentChecks, pollRecords, engineRuns, jobs, tracking: { listProjects: () => opts.tracked ?? [] }, configuredProjects: { list: () => (opts.configured === false ? [] : [{ id: "org:o/1", seq: 1, owner: "o", ownerType: "org" as const, number: 1, statusField: "Status", closedStatuses: [] }]) }, unitOfWork: new SqliteUnitOfWork(db), clock,
    pollIntervalMin: 5, ghHost: "ghes.example", claudeCliConfigPath: "/fake/config/claude-cli.local.json", logFile: opts.logFile ?? null, buildInfo: () => opts.build ?? { version: "dev", commit: null }, pushMetrics: () => opts.push ?? { connections: 0, requestsPerSecond: 0 },
  });
  return { query, pollRecords, engineRuns, environmentChecks, clock, probed: () => probed, jobs };
}

describe("StatusQuery (009)", () => {
  it("trạng thái ban đầu: chưa kiểm, chưa poll, hàng đợi trống, không vấn đề", () => {
    const { query } = setup();
    expect(query.get()).toEqual({
      environment: { state: "never", checkedAt: null, ghHost: "ghes.example", github: null, claudeCli: null, claudeCliConfigPath: "/fake/config/claude-cli.local.json" },
      poll: { intervalMin: 5, last: null, lastSuccessAt: null, overdue: false, configured: true, projects: [] },
      queue: { queued: 0, running: 0, failed: 0, failedByReason: {} },
      lastEngineRun: null,
      problems: [],
      logFile: null,
      build: { version: "dev", commit: null },
      push: { connections: 0, requestsPerSecond: 0 },
    });
    expect(query.summary()).toEqual({ problems: [] });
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
    expect(view.lastEngineRun).toEqual({ at: "2026-12-01T02:59:00.000Z", outcome: "timeout" });
    expect(view.problems).toEqual(["github", "poll_overdue", "engine_failed"]);
    expect(s.query.summary().problems).toEqual(view.problems);
    expect(view.logFile).toBe("/x/app.log");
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
    const base = { ownerType: "org" as const, baselinedAt: null, lastPolledAt: null, statusField: "Status", closedStatuses: [], source: "config" as const, removedAt: null };
    const tracked: TrackedProject[] = [
      { ...base, id: "org:fake/1", owner: "fake", number: 1, seq: 1, title: "Fake Project", lastPoll: { finishedAt: "2026-12-01T03:00:00.000Z", status: "OK" } },
      { ...base, id: "org:fake/2", owner: "fake", number: 2, seq: 2, title: null, lastPoll: null },
    ];
    const { query } = setup({ tracked });
    expect(query.get().poll.projects).toEqual([
      { seq: 1, title: "Fake Project", owner: "fake", ownerType: "org", number: 1, last: { finishedAt: "2026-12-01T03:00:00.000Z", status: "OK" } },
      { seq: 2, title: null, owner: "fake", ownerType: "org", number: 2, last: null },
    ]);
  });
});
