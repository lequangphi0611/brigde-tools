import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fileURLToPath } from "node:url";
import type { Translator } from "@app/core-translate";
import { acquireInstanceLock } from "./shared/infrastructure/instance-lock.ts";
import { buildDeps, buildFakeTranslationEngines, buildRealTranslator, jobKeyCheckOf, openRealTranslationRuntime, REQUESTER_KEY_UNAVAILABLE_MESSAGE, type Deps } from "./composition-root.ts";
import { EngineCallLog } from "./tools/translator/test-harness/recording-engine.ts";
import { SqliteTranslationJobRepository } from "./tools/translator/contexts/translation/infrastructure/sqlite-translation-job-repository.ts";
import { SqliteUserAccountRepository } from "./contexts/identity-access/infrastructure/sqlite-user-account-repository.ts";
import { SqliteUserAccessRepository } from "./contexts/identity-access/infrastructure/sqlite-user-access-repository.ts";
import { SqliteInviteRepository } from "./contexts/identity-access/infrastructure/sqlite-invite-repository.ts";
import { SqliteToastRepository } from "./tools/translator/contexts/notification/infrastructure/sqlite-toast-repository.ts";
import { startup } from "./startup.ts";
import { GhCliGateway } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.ts";
import { setupFakeGh } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/testing/fake-gh-setup.ts";
import type { GitHubFixture } from "./tools/translator/test-harness/github-fixture.ts";
import { systemClock } from "./shared/ports/clock.port.ts";
import { openAppStorage } from "./shared/infrastructure/sqlite/app-storage.ts";
import { loadMigrations } from "./shared/infrastructure/sqlite/migrations.ts";
import { createApp } from "./server/app.ts";
import { createLifecycle } from "./lifecycle.ts";
import { RecordingNotifier } from "./tools/translator/test-harness/fakes.ts";
import { SelfGrantProject } from "./tools/translator/contexts/tracking/application/self-grant-project.ts";
import type { Notifier } from "./tools/translator/shared/ports/notifier.port.ts";

/** (116) Dịch ngay của admin: phạm vi all, luật key `app`. */
const ALL_SCOPE = { kind: "all" } as const;
const ADMIN_TRANSLATE = { scope: { kind: "all" }, requester: { userId: 1, keyRule: "app" } } as const;

let dir: string;
/** Các test dựng lại nhánh thật trong cùng process không kiểm khoá (007a có test riêng). */
const noLock = () => ({ ok: true as const, release: () => {} });
const prev = process.env["APP_DATA_DIR"];
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "ghit-root-"));
  process.env["APP_DATA_DIR"] = dir;
});
afterEach(() => {
  if (prev === undefined) delete process.env["APP_DATA_DIR"];
  else process.env["APP_DATA_DIR"] = prev;
  rmSync(dir, { recursive: true, force: true });
});

describe("composition root fake (AC-12)", () => {
  it("settings dùng được ngay, không tạo file trong dataDir", () => {
    const deps = buildDeps("fake");
    expect(deps.settings.get("notification.pausedUntil")).toBeNull();
    deps.settings.set("notification.pausedUntil", "X");
    expect(deps.settings.get("notification.pausedUntil")).toBe("X");
    expect(readdirSync(dir)).toEqual([]);
  });

  it("/__test__/reset xoá dữ liệu, giữ schema và schemaVersion", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const version = deps.storage.schemaVersion();
    deps.settings.set("notification.pausedUntil", "X");
    const res = await app.request("/__test__/reset", { method: "POST" });
    expect(res.status).toBe(200);
    expect(deps.settings.get("notification.pausedUntil")).toBeNull();
    expect(deps.storage.schemaVersion()).toBe(version);
    deps.settings.set("tracking.after", "ok");
    expect(deps.settings.get("tracking.after")).toBe("ok");
  });

  it("hai lần buildDeps cho hai DB độc lập", () => {
    const a = buildDeps("fake");
    const b = buildDeps("fake");
    a.settings.set("notification.pausedUntil", "A");
    expect(b.settings.get("notification.pausedUntil")).toBeNull();
  });
});

describe("composition root fake: cache bản dịch (003 AC-16)", () => {
  it("translator có cache SQLite: dịch hai lần cùng kết quả, bảng translation có 1 hàng", async () => {
    const deps = buildDeps("fake");
    const request = { direction: { from: "ja", to: "vi" }, segments: [{ id: "a", text: "ログイン" }], context: { glossary: [] } } as const;
    const first = await deps.translationEngines.select(null).translator.translate(request);
    expect(first.segments).toEqual([{ id: "a", text: "[vi] ログイン" }]);
    expect(first.model).toBe("fake");
    const second = await deps.translationEngines.select(null).translator.translate(request);
    expect(second.segments).toEqual(first.segments);
    expect(second.model).toBeNull();
    expect((deps.storage.raw.prepare("SELECT count(*) n FROM translation").get() as { n: number }).n).toBe(1);
  });
});

describe("116 AC-17 nhánh fake: engine theo credential mà job chọn", () => {
  const URL_ = "https://litellm.corp-test.local";
  const request = { direction: { from: "ja", to: "vi" }, segments: [{ id: "a", text: "ログイン" }], context: { glossary: [] } } as const;
  const MEMBER_OWN = { userId: 7, keyRule: "requester" } as const;
  const MEMBER_NO_KEY = { userId: 8, keyRule: "requester" } as const;
  const ADMIN = { userId: 1, keyRule: "app" } as const;

  function apiDeps(): Deps {
    const deps = buildDeps("fake");
    expect(deps.aiSettings.saveBaseUrl.save(URL_, 1)).toEqual({ ok: true });
    expect(deps.aiSettings.saveAppKey.save({ token: "sk-app-0123456789abcdefAPPK", model: "app-m" }, 1)).toEqual({ ok: true });
    expect(deps.accountAiKey.saveKey.save(7, { token: "sk-usr-0123456789abcdefUSRK", model: "m1" })).toEqual({ ok: true });
    deps.aiSettings.selectProvider.select("anthropic-api", 1);
    return deps;
  }
  const calls = (deps: Deps) => deps.harness!.engineCalls.list();

  it("radio CLI → claude-cli, model null, nguồn cli với mọi người yêu cầu", async () => {
    const deps = buildDeps("fake");
    for (const requester of [null, ADMIN, MEMBER_OWN]) {
      const selected = deps.translationEngines.select(requester);
      expect(selected).toMatchObject({ provider: "claude-cli", keySource: "cli" });
    }
    await deps.translationEngines.select(MEMBER_OWN).translator.translate(request);
    expect(calls(deps)).toEqual([{ provider: "claude-cli", model: null }]);
  });

  it("radio API: key riêng của người yêu cầu → model m1, nguồn user; chưa có key riêng → key chung app-m, nguồn app; admin/null → key app", async () => {
    const deps = apiDeps();
    const own = deps.translationEngines.select(MEMBER_OWN);
    expect(own).toMatchObject({ provider: "anthropic-api", keySource: "user" });
    await own.translator.translate(request);
    const shared = deps.translationEngines.select(MEMBER_NO_KEY);
    expect(shared.keySource).toBe("app");
    await shared.translator.translate({ ...request, segments: [{ id: "b", text: "設定" }] });
    const admin = deps.translationEngines.select(ADMIN);
    expect(admin.keySource).toBe("app");
    await admin.translator.translate({ ...request, segments: [{ id: "c", text: "保存" }] });
    const none = deps.translationEngines.select(null);
    expect(none.keySource).toBe("app");
    await none.translator.translate({ ...request, segments: [{ id: "d", text: "削除" }] });
    expect(calls(deps)).toEqual([
      { provider: "anthropic-api", model: "m1" },
      { provider: "anthropic-api", model: "app-m" },
      { provider: "anthropic-api", model: "app-m" },
      { provider: "anthropic-api", model: "app-m" },
    ]);
  });

  it("radio API, tắt key chung member-translate: người chưa có key riêng → not_configured, nguồn null, engine không được gọi; admin vẫn dùng key app", async () => {
    const deps = apiDeps();
    expect(deps.aiSettings.setSharedKeyScope.set("member-translate", false, 1)).toMatchObject({ ok: true });
    const selected = deps.translationEngines.select(MEMBER_NO_KEY);
    expect(selected).toMatchObject({ provider: "anthropic-api", keySource: null });
    await expect(selected.translator.translate(request)).rejects.toMatchObject({ reason: "not_configured", message: REQUESTER_KEY_UNAVAILABLE_MESSAGE, detail: "shared_key_off" });
    expect(deps.translationEngines.select(MEMBER_OWN).keySource).toBe("user");
    expect(deps.translationEngines.select(ADMIN).keySource).toBe("app");
    // Tắt key chung của worklog không ảnh hưởng dịch.
    expect(deps.aiSettings.setSharedKeyScope.set("member-translate", true, 1)).toMatchObject({ ok: true });
    expect(deps.aiSettings.setSharedKeyScope.set("worklog", false, 1)).toMatchObject({ ok: true });
    expect(deps.translationEngines.select(MEMBER_NO_KEY).keySource).toBe("app");
    expect(calls(deps)).toEqual([]);
  });

  it("luật requester không bao giờ rơi sang key app; luật app không đọc key người dùng (needs_reentry)", async () => {
    const storage = openAppStorage({ path: ":memory:" });
    const log = new EngineCallLog();
    const inner: Translator = { translate: async (r) => ({ segments: r.segments.map((s) => ({ id: s.id, text: `[vi] ${s.text}` })), model: "fake" }) };
    const userAsked: number[] = [];
    const engines = buildFakeTranslationEngines({
      storage,
      clock: systemClock,
      provider: { read: () => "anthropic-api" },
      credentials: { resolve: () => ({ ok: true, credential: { token: "t", baseUrl: URL_, model: "adm-m", authHeader: "bearer" } }) },
      userCredentials: {
        resolveForUser: (userId) => {
          userAsked.push(userId);
          return { ok: false, reason: "key_needs_reentry" };
        },
      },
      inner,
      calls: log,
    });
    const member = engines.select(MEMBER_OWN);
    expect(member.keySource).toBeNull();
    await expect(member.translator.translate(request)).rejects.toMatchObject({ reason: "not_configured", detail: "key_needs_reentry" });
    const admin = engines.select(ADMIN);
    expect(admin.keySource).toBe("app");
    await admin.translator.translate(request);
    expect(userAsked).toEqual([7]);
    expect(log.list()).toEqual([{ provider: "anthropic-api", model: "adm-m" }]);
    storage.close();
  });

  it("jobKeyCheckOf: radio CLI → ok không đọc key; radio API → lý do của luật key chung (member-translate)", () => {
    const asked: string[] = [];
    let radio: "claude-cli" | "anthropic-api" = "claude-cli";
    const check = jobKeyCheckOf({
      provider: { read: () => radio },
      userCredentials: {
        resolveForUser: (userId, feature) => {
          asked.push(`${userId}:${feature}`);
          return userId === 7 ? { ok: true, credential: { token: "t", baseUrl: URL_, model: "m1", authHeader: "bearer" }, keySource: "user" } : { ok: false, reason: "shared_key_off" };
        },
      },
    });
    expect(check.check(MEMBER_NO_KEY)).toEqual({ ok: true });
    expect(asked).toEqual([]);
    radio = "anthropic-api";
    expect(check.check(MEMBER_OWN)).toEqual({ ok: true });
    expect(check.check(MEMBER_NO_KEY)).toEqual({ ok: false, reason: "shared_key_off" });
    expect(asked).toEqual(["7:member-translate", "8:member-translate"]);
  });
});

describe("116 AC-19 nhánh fake: Hàng đợi đọc tên người yêu cầu qua AccountNames", () => {
  it("người yêu cầu là admin mặc định → name fake-user; tài khoản không còn → name null", () => {
    const deps = buildDeps("fake");
    const admin = new SqliteUserAccountRepository(deps.harness!.storage).list().find((a) => a.username === "fake-user")!;
    const jobs = new SqliteTranslationJobRepository(deps.harness!.storage);
    jobs.requestTranslation({ projectId: "p", issueId: "A", contentIds: ["title:A"], occurredAt: "2026-12-01T03:00:00.000Z", requester: { userId: admin.id, keyRule: "app" } });
    jobs.requestTranslation({ projectId: "p", issueId: "B", contentIds: ["title:B"], occurredAt: "2026-12-01T03:01:00.000Z", requester: { userId: 999, keyRule: "requester" } });
    const waiting = deps.queries.queue.get().waiting;
    expect(waiting.map((r) => [r.issueId, r.requester])).toEqual([
      ["A", { userId: admin.id, name: "fake-user", keyRule: "app" }],
      ["B", { userId: 999, name: null, keyRule: "requester" }],
    ]);
  });
});

describe("buildRealTranslator (003b)", () => {
  const FAKE = fileURLToPath(new URL("../../../packages/ai-core/src/infrastructure/claude-cli/testing/fake-claude-cli.mjs", import.meta.url));
  const request = {
    direction: { from: "ja", to: "vi" },
    segments: [{ id: "title", text: "ログイン不具合" }, { id: "body", text: "再現手順があります" }],
    context: { glossary: [] },
  } as const;

  function setup() {
    const record = path.join(dir, "rec.jsonl");
    const configPath = path.join(dir, "cli.json");
    writeFileSync(configPath, JSON.stringify({ command: process.execPath, args: [FAKE, "--fake-record", record], timeoutSeconds: 30 }));
    const calls = () => {
      try {
        return readFileSync(record, "utf8").trim().split("\n").filter(Boolean).length;
      } catch {
        return 0;
      }
    };
    return { configPath, calls };
  }

  it("dịch hai lần với SQLite :memory:, lần hai không gọi CLI; observer và wrapInner hoạt động", async () => {
    const { configPath, calls } = setup();
    const storage = openAppStorage({ path: ":memory:" });
    try {
      const lookups: Array<{ hits: number; misses: number }> = [];
      let innerCalls = 0;
      const translator = buildRealTranslator({
        configPath,
        storage,
        clock: systemClock,
        observer: { lookedUp: (s) => lookups.push(s) },
        wrapInner: (inner): Translator => ({
          translate: (r) => {
            innerCalls++;
            return inner.translate(r);
          },
        }),
      });
      const first = await translator.translate(request);
      expect(first.segments).toEqual([
        { id: "title", text: "[vi] ログイン不具合" },
        { id: "body", text: "[vi] 再現手順があります" },
      ]);
      expect(calls()).toBe(1);
      const second = await translator.translate(request);
      expect(second.segments).toEqual(first.segments);
      expect(calls()).toBe(1);
      expect(innerCalls).toBe(1);
      expect(lookups).toEqual([{ hits: 0, misses: 2 }, { hits: 2, misses: 0 }]);
      expect((storage.raw.prepare("SELECT count(*) n FROM translation").get() as { n: number }).n).toBe(2);
    } finally {
      storage.close();
    }
  });

  it("openRealTranslationRuntime mở <dataDir>/app.db thật và cache vào đó", async () => {
    const { configPath, calls } = setup();
    const runtime = openRealTranslationRuntime({ dataDir: dir, configPath });
    try {
      await runtime.translator.translate(request);
      await runtime.translator.translate(request);
      expect(calls()).toBe(1);
    } finally {
      runtime.storage.close();
    }
    const reopened = openAppStorage({ path: path.join(dir, "app.db") });
    try {
      expect((reopened.raw.prepare("SELECT count(*) n FROM translation").get() as { n: number }).n).toBe(2);
    } finally {
      reopened.close();
    }
  });

  it("007a AC-3: dataDir đang bị khoá một instance thì openRealTranslationRuntime vẫn chạy (không lấy khoá)", async () => {
    const { configPath, calls } = setup();
    const lock = acquireInstanceLock(dir, { now: () => new Date() });
    expect(lock.ok).toBe(true);
    const runtime = openRealTranslationRuntime({ dataDir: dir, configPath });
    try {
      await runtime.translator.translate(request);
      expect(calls()).toBe(1);
    } finally {
      runtime.storage.close();
      if (lock.ok) lock.release();
    }
  });

  it("openRealTranslationRuntime: dataDir không mở được → StorageError", () => {
    const file = path.join(dir, "la-file");
    writeFileSync(file, "x");
    expect(() => openRealTranslationRuntime({ dataDir: file, configPath: "x.json" })).toThrow(expect.objectContaining({ name: "StorageError" }));
  });

  it("cấu hình thiếu → not_configured, báo qua observer.cacheFailed(engineVersion)", async () => {
    const storage = openAppStorage({ path: ":memory:" });
    try {
      const stages: string[] = [];
      const translator = buildRealTranslator({
        configPath: path.join(dir, "khong-co.json"),
        storage,
        clock: systemClock,
        observer: { cacheFailed: (stage) => stages.push(stage) },
      });
      await expect(translator.translate(request)).rejects.toMatchObject({ name: "TranslationFailure", reason: "not_configured" });
      expect(stages).toEqual(["engineVersion"]);
    } finally {
      storage.close();
    }
  });
});

describe("composition root nhánh thật (005c AC-3, AC-5)", () => {
  const project = { owner: "fake", ownerType: "org", number: 1 } as const;
  const iss = (nodeId: string, n: number) => ({
    nodeId, repo: "o/r", number: n, url: `https://x/${nodeId}`, title: `t${n}`, body: `b${n}`, assignees: [], updatedAt: "2026-11-03T00:00:00Z", comments: [],
  });
  const fixture: GitHubFixture = {
    project,
    statusField: { name: "Status", kind: "single_select", options: [{ name: "Done", optionId: "o1" }] },
    items: [1, 2, 3].map((n) => ({ kind: "issue" as const, issue: iss(`I_${n}`, n) })),
  };
  const GH_ENV = { GH_HOST: "ghes.example.test" };

  function boot(mode: string, env?: Record<string, string>) {
    writeFileSync(path.join(dir, "config.json"), JSON.stringify({ project: { owner: "fake", number: 1 }, pollIntervalMin: 7, claudeCliConfig: path.join(dir, "no-such.json") }));
    const started = startup({ env: { ...GH_ENV, APP_DATA_DIR: dir }, platform: process.platform, homedir: "/unused", acquireLock: noLock });
    if (!started.ok) throw new Error(started.lines.join("\n"));
    const fake = setupFakeGh(fixture, mode, {}, { ...GH_ENV, ...env });
    const lines: string[] = [];
    const aiLines: string[] = [];
    const delays: number[] = [];
    const deps = buildDeps("real", {
      config: started.config,
      storage: started.storage,
      dataDir: started.dataDir,
      log: (l) => void (l.startsWith("[projects] ") || l.startsWith("[whats-new] ") ? undefined : l.startsWith("[ai-secrets] ") ? aiLines.push(l) : lines.push(l)), // dòng đồng bộ project kiểm riêng (013a AC-5); dòng [ai-secrets] kiểm riêng (067); dòng [whats-new] kiểm ở composition-root.whats-new.wiring.test.ts (125)
      gh: fake.config,
      schedule: (_fn, ms) => (delays.push(ms), () => {}),
    });
    return { deps, lines, aiLines, delays, fake };
  }
  const cycle = async (deps: Deps, lines: string[]) => {
    const { formatPollLine } = await import("./tools/translator/contexts/tracking/application/poll-line.ts");
    const line = formatPollLine(await deps.pollCycle!.run(), 1);
    lines.push(line);
    return line;
  };

  it("AC-3: DB ở <dataDir>/app.db, schema mới nhất, GhCliGateway, BASELINE rồi OK new=0 sau khi dựng lại", async () => {
    const a = boot("ok");
    expect(a.deps.storage.schemaVersion()).toBe(loadMigrations().length);
    expect(readdirSync(dir)).toContain("app.db");
    expect(a.deps.github).toBeInstanceOf(GhCliGateway);
    expect(a.deps.harness).toBeUndefined();
    expect(await cycle(a.deps, a.lines)).toMatch(/^\[poll\] BASELINE project=1 issues=3 /);
    a.deps.storage.close();

    const b = boot("ok");
    const line = await cycle(b.deps, b.lines);
    expect(line).toMatch(/^\[poll\] OK /);
    expect(line).toContain("new=0");
    b.deps.storage.close();
  });

  it("AC-3: scheduler dùng pollIntervalMin của cấu hình và chạy chu kỳ đầu qua log", async () => {
    const a = boot("ok");
    a.deps.scheduler!.start();
    await vi.waitFor(() => expect(a.delays).toEqual([7 * 60_000]));
    expect(a.lines[0]).toMatch(/^\[poll\] BASELINE project=1 issues=3 /);
    a.deps.scheduler!.stop();
    a.deps.storage.close();
  });

  it("AC-5: gh chưa đăng nhập không chặn khởi động; chuyển sang ok thì BASELINE", async () => {
    const a = boot("auth");
    const first = await cycle(a.deps, a.lines);
    expect(first).toMatch(/^\[poll\] FAIL project=1 github:not_authenticated ms=\d+/);
    expect(a.deps.storage.raw.prepare("SELECT count(*) n FROM tracked_project WHERE baselined_at IS NOT NULL").get()).toEqual({ n: 0 });
    (a.fake.config.env as Record<string, string>)["FAKE_GH_MODE"] = "ok";
    expect(await cycle(a.deps, a.lines)).toMatch(/^\[poll\] BASELINE /);
    a.deps.storage.close();
  });

  it("claudeCliConfig của config được truyền vào translator: file không tồn tại thì dịch lỗi not_configured", async () => {
    const a = boot("ok");
    const req = { direction: { from: "ja", to: "vi" }, segments: [{ id: "a", text: "ログイン" }], context: { glossary: [] } } as const;
    await expect(a.deps.translationEngines.select(null).translator.translate(req)).rejects.toMatchObject({ reason: "not_configured" });
    // Tạo file đúng tại đường dẫn của config (đọc lại mỗi lần dịch): dịch thành công chứng tỏ đường dẫn đó được dùng.
    const fakeCli = fileURLToPath(new URL("../../../packages/ai-core/src/infrastructure/claude-cli/testing/fake-claude-cli.mjs", import.meta.url));
    writeFileSync(path.join(dir, "no-such.json"), JSON.stringify({ command: process.execPath, args: [fakeCli], timeoutSeconds: 30 }));
    expect((await a.deps.translationEngines.select(null).translator.translate(req)).segments).toEqual([{ id: "a", text: "[vi] ログイン" }]);
    a.deps.storage.close();
  });

  it("thiếu RealWiring thì ném", () => {
    expect(() => buildDeps(undefined)).toThrow();
  });
});

const FAKE_CLI = fileURLToPath(new URL("../../../packages/ai-core/src/infrastructure/claude-cli/testing/fake-claude-cli.mjs", import.meta.url));

/** Dựng nhánh thật trong thư mục tạm với fake-gh + fake-claude-cli (006c); hẹn giờ của poller và worker đều do test điều khiển. */
function bootQueue(opts: { ghMode?: string; cli?: { mode: string; delay?: number } | "missing"; queue?: Record<string, number>; initialIssue?: boolean; notifier?: Notifier; platform?: NodeJS.Platform; lan?: unknown } = {}) {
  const marker = { owner: "OWNER-SECRET", title: "TITLE-SECRET", body: "BODY-SECRET" };
  const cliPath = path.join(dir, "cli.json");
  if (opts.cli !== "missing") {
    const cli = opts.cli ?? { mode: "ok" };
    writeFileSync(cliPath, JSON.stringify({ command: process.execPath, args: [FAKE_CLI, "--fake-mode", cli.mode, ...(cli.delay ? ["--fake-delay", String(cli.delay)] : [])], timeoutSeconds: 30 }));
  }
  writeFileSync(
    path.join(dir, "config.json"),
    JSON.stringify({ project: { owner: marker.owner, number: 1 }, pollIntervalMin: 5, claudeCliConfig: cliPath, ...(opts.queue ? { translationQueue: opts.queue } : {}), ...(opts.lan ? { lan: opts.lan } : {}) }),
  );
  const started = startup({ env: { GH_HOST: "ghes.example.test", APP_DATA_DIR: dir }, platform: process.platform, homedir: "/unused", acquireLock: noLock });
  if (!started.ok) throw new Error(started.lines.join("\n"));
  const iss = (nodeId: string, n: number, title = `t${n}`, body = `b${n}`) => ({
    nodeId, repo: "o/r", number: n, url: `https://x/${nodeId}`, title, body, assignees: [], updatedAt: "2026-11-03T00:00:00Z", comments: [],
  });
  const fixture = (extra: boolean): GitHubFixture => ({
    project: { owner: marker.owner, ownerType: "org", number: 1, title: "PROJECT-TITLE" },
    statusField: { name: "Status", kind: "single_select", options: [{ name: "Done", optionId: "o1" }] },
    items: [
      ...[1, 2].map((n) => ({ kind: "issue" as const, issue: iss(`I_${n}`, n) })),
      ...(extra ? [{ kind: "issue" as const, issue: { ...iss("I_NODE-SECRET", 3, marker.title, marker.body), updatedAt: "2026-12-01T00:00:00Z" } }] : []),
    ],
  });
  const fake = setupFakeGh(fixture(opts.initialIssue ?? false), opts.ghMode ?? "ok", {}, { GH_HOST: "ghes.example.test" });
  const fixturePath = fake.config.env!["FAKE_GH_FIXTURE"]!;
  const lines: string[] = [];
  const syncLines: string[] = [];
  const aiLines: string[] = [];
  let pollTimer: (() => void) | undefined;
  const workerTimers: number[] = [];
  const deps = buildDeps("real", {
    config: started.config,
    storage: started.storage,
    dataDir: started.dataDir,
    log: (l) => void (l.startsWith("[projects] ") ? syncLines.push(l) : l.startsWith("[ai-secrets] ") ? aiLines.push(l) : l.startsWith("[whats-new] ") ? undefined : lines.push(l)), // dòng [ai-secrets] kiểm riêng (067); dòng [whats-new] kiểm ở composition-root.whats-new.wiring.test.ts (125)
    gh: fake.config,
    schedule: (fn) => ((pollTimer = fn), () => {}),
    translationSchedule: (_fn, ms) => (workerTimers.push(ms), () => {}),
    port: 4317,
    ghHost: "ghes.example.test",
    ...(opts.notifier ? { notifier: opts.notifier } : {}),
    ...(opts.platform ? { platform: opts.platform } : {}),
  });
  const closed: string[] = [];
  const exits: number[] = [];
  const lifecycle = createLifecycle({ deps, log: (l) => lines.push(l), closeServer: () => closed.push("server"), exit: (c) => exits.push(c) });
  return {
    deps,
    lifecycle,
    exits,
    lines,
    syncLines,
    aiLines,
    marker,
    workerTimers,
    addIssue: () => writeFileSync(fixturePath, JSON.stringify(fixture(true))),
    /** Ghi đè fixture GitHub của fake-gh (011). */
    setFixture: (f: GitHubFixture) => writeFileSync(fixturePath, JSON.stringify(f)),
    fixture,
    /** Kích chu kỳ poll kế tiếp (timer của PollScheduler). */
    firePoll: () => pollTimer!(),
  };
}
const waitLine = (lines: string[], re: RegExp) => vi.waitFor(() => expect(lines.some((l) => re.test(l))).toBe(true), { timeout: 15_000, interval: 25 });

describe("006c nhánh thật: nudge sau chu kỳ poll (AC-7)", () => {
  it("issue mới được dịch ngay sau chu kỳ mà không cần kích timer của worker", async () => {
    const a = bootQueue();
    const worker = a.deps.translationWorker!;
    worker.start();
    a.deps.scheduler!.start();
    await waitLine(a.lines, /^\[poll\] BASELINE/);
    a.addIssue();
    a.firePoll();
    await waitLine(a.lines, /^\[translate\] OK job=\d+ segments=2 chars=\d+ engine=called attempt=1 ms=\d+ provider=claude-cli requester=- key=cli$/);
    expect(a.lines.find((l) => l.startsWith("[poll] OK"))).toContain("new=1");
    expect(a.workerTimers.every((ms) => ms <= 60_000)).toBe(true);
    worker.stop();
    a.deps.scheduler!.stop();
    a.deps.storage.close();
  });

  it("chu kỳ poll FAIL vẫn nudge, không lỗi", async () => {
    const a = bootQueue({ ghMode: "auth" });
    a.deps.translationWorker!.start();
    a.deps.scheduler!.start();
    await waitLine(a.lines, /^\[poll\] FAIL project=1 github:not_authenticated/);
    await new Promise((r) => setTimeout(r, 50));
    expect(a.lines.filter((l) => l.startsWith("[translate]"))).toEqual([]);
    a.deps.translationWorker!.stop();
    a.deps.scheduler!.stop();
    a.deps.storage.close();
  });

  it("011 AC-10 translateNow: queued > 0 thì nudge worker đúng một lần sau commit, queued = 0 thì không", async () => {
    const a = bootQueue();
    const nudge = vi.spyOn(a.deps.translationWorker!, "nudge");
    a.deps.scheduler!.start();
    await waitLine(a.lines, /^\[poll\] BASELINE/);
    a.addIssue();
    a.firePoll();
    await waitLine(a.lines, /^\[poll\] OK/);
    a.deps.scheduler!.stop();
    a.deps.storage.raw.exec("DELETE FROM job"); // bỏ job new_issue để nội dung thành "chưa dịch"
    nudge.mockClear();
    expect(a.deps.translateNow("I_NODE-SECRET", ADMIN_TRANSLATE)).toEqual({ kind: "queued", count: 2 });
    expect(nudge).toHaveBeenCalledTimes(1);
    expect(a.deps.translateNow("I_NODE-SECRET", ADMIN_TRANSLATE)).toEqual({ kind: "queued", count: 0 });
    expect(a.deps.translateNow("I_1", ADMIN_TRANSLATE)).toEqual({ kind: "queued", count: 0 }); // chỉ có mốc
    expect(a.deps.translateNow("khong-co", ADMIN_TRANSLATE)).toEqual({ kind: "issue_not_found" });
    expect(nudge).toHaveBeenCalledTimes(1);
    a.deps.storage.close();
  });

  it("011 AC-25 openIssueByUrl: một dòng [open-issue] không lộ URL/id; có ContentChanged thì nudge một lần, không thì không", async () => {
    const a = bootQueue();
    const nudge = vi.spyOn(a.deps.translationWorker!, "nudge");
    a.deps.scheduler!.start();
    await waitLine(a.lines, /^\[poll\] BASELINE/);
    a.deps.scheduler!.stop();
    // I_1 chỉ có mốc; trên GitHub có thêm comment mới và issue mới hơn mốc
    const base = a.fixture(false);
    const first = base.items[0] as Extract<GitHubFixture["items"][number], { kind: "issue" }>;
    a.setFixture({ ...base, items: [{ ...first, issue: { ...first.issue, updatedAt: "2026-11-05T00:00:00Z", comments: [{ nodeId: "C_new", author: "u", body: "BODY-SECRET", createdAt: "2026-11-04T00:00:00Z", updatedAt: "2026-11-04T00:00:00Z" }] } }, ...base.items.slice(1)] });
    nudge.mockClear();
    a.lines.length = 0;
    expect(await a.deps.openIssueByUrl("https://ghes.example.test/o/r/issues/1", ALL_SCOPE)).toEqual({ kind: "opened", issueId: "I_1", events: 1 });
    expect(nudge).toHaveBeenCalledTimes(1);
    expect(a.lines).toEqual(["[open-issue] OK events=1"]);
    expect(await a.deps.openIssueByUrl("https://ghes.example.test/o/r/issues/2", ALL_SCOPE)).toEqual({ kind: "opened", issueId: "I_2", events: 0 });
    expect(await a.deps.openIssueByUrl("https://ghes.example.test/o/r/issues/99", ALL_SCOPE)).toEqual({ kind: "issue_not_found" });
    expect(await a.deps.openIssueByUrl("https://github.com/o/r/issues/1", ALL_SCOPE)).toEqual({ kind: "invalid_url", reason: "wrong_host" });
    expect(await a.deps.openIssueByUrl("https://ghes.example.test/o/r/issues/2", { kind: "only", projectIds: new Set(["org:khac/9"]) })).toEqual({ kind: "out_of_scope" }); // 117
    expect(nudge).toHaveBeenCalledTimes(1);
    expect(a.lines).toEqual(["[open-issue] OK events=1", "[open-issue] OK events=0", "[open-issue] NOT_FOUND", "[open-issue] INVALID reason=wrong_host", "[open-issue] OUT_OF_SCOPE"]);
    expect(a.lines.join("\n")).not.toMatch(/ghes|o\/r|I_1|SECRET/);
    a.deps.storage.close();
  });

  it("023 AC-8 loadIssue: một dòng [load-issue] không lộ id/repo/title; events > 0 thì nudge đúng một lần; lỗi lạ → FAIL reason=internal", async () => {
    const a = bootQueue();
    const nudge = vi.spyOn(a.deps.translationWorker!, "nudge");
    a.deps.scheduler!.start();
    await waitLine(a.lines, /^\[poll\] BASELINE/);
    a.deps.scheduler!.stop();
    const base = a.fixture(false);
    const first = base.items[0] as Extract<GitHubFixture["items"][number], { kind: "issue" }>;
    a.setFixture({ ...base, items: [{ ...first, issue: { ...first.issue, updatedAt: "2026-11-05T00:00:00Z", comments: [{ nodeId: "C_new", author: "u", body: "BODY-SECRET", createdAt: "2026-11-04T00:00:00Z", updatedAt: "2026-11-04T00:00:00Z" }] } }, ...base.items.slice(1)] });
    nudge.mockClear();
    a.lines.length = 0;
    expect(await a.deps.loadIssue("I_1", ALL_SCOPE)).toEqual({ kind: "opened", issueId: "I_1", events: 1 });
    expect(nudge).toHaveBeenCalledTimes(1);
    expect(await a.deps.loadIssue("I_2", ALL_SCOPE)).toEqual({ kind: "opened", issueId: "I_2", events: 0 });
    expect(await a.deps.loadIssue("khong-co", ALL_SCOPE)).toEqual({ kind: "issue_not_found" });
    expect(nudge).toHaveBeenCalledTimes(1);
    expect(await a.deps.loadIssue("I_2", { kind: "only", projectIds: new Set(["org:khac/9"]) })).toEqual({ kind: "out_of_scope" }); // 117
    expect(a.lines).toEqual(["[load-issue] OK events=1", "[load-issue] OK events=0", "[load-issue] NOT_FOUND", "[load-issue] OUT_OF_SCOPE"]);
    expect(a.lines.join("\n")).not.toMatch(/ghes|o\/r|I_1|SECRET/);
    a.deps.storage.raw.exec("PRAGMA foreign_keys = OFF; DROP TABLE issue");
    a.lines.length = 0;
    await expect(a.deps.loadIssue("I_1", ALL_SCOPE)).rejects.toThrow();
    expect(a.lines).toEqual(["[load-issue] FAIL reason=internal"]);
  });

  it("011 openIssueByUrl: use case ném lỗi lạ → một dòng [open-issue] FAIL reason=internal rồi ném lại", async () => {
    const a = bootQueue();
    a.deps.scheduler!.start();
    await waitLine(a.lines, /^\[poll\] BASELINE/);
    a.deps.scheduler!.stop();
    a.deps.storage.raw.exec("PRAGMA foreign_keys = OFF; DROP TABLE issue"); // lỗi lưu trữ, không phải GitHubFailure
    a.lines.length = 0;
    await expect(a.deps.openIssueByUrl("https://ghes.example.test/o/r/issues/1", ALL_SCOPE)).rejects.toThrow();
    expect(a.lines).toEqual(["[open-issue] FAIL reason=internal"]);
  });

  it("chưa start(): nudge sau chu kỳ không lấy job nào", async () => {
    const a = bootQueue();
    a.deps.scheduler!.start();
    await waitLine(a.lines, /^\[poll\] BASELINE/);
    a.addIssue();
    a.firePoll();
    await waitLine(a.lines, /^\[poll\] OK/);
    await new Promise((r) => setTimeout(r, 100));
    expect(a.lines.filter((l) => l.startsWith("[translate]"))).toEqual([]);
    expect(a.deps.storage.raw.prepare("SELECT count(*) n FROM job WHERE status = 'queued'").get()).toEqual({ n: 1 });
    a.deps.scheduler!.stop();
    a.deps.storage.close();
  });
});

describe("006c nhánh thật dùng translationQueue của config.json (AC-12)", () => {
  async function failOnce(queue: Record<string, number>) {
    const a = bootQueue({ cli: { mode: "fail" }, queue });
    a.deps.translationWorker!.start();
    a.deps.scheduler!.start();
    await waitLine(a.lines, /^\[poll\] BASELINE/);
    a.addIssue();
    a.firePoll();
    await waitLine(a.lines, /^\[translate\] (RETRY|FAIL) /);
    a.deps.translationWorker!.stop();
    a.deps.scheduler!.stop();
    const jobs = a.deps.storage.raw.prepare("SELECT status, attempts FROM job").all();
    a.deps.storage.close();
    return { lines: a.lines, jobs };
  }
  it("maxAttempts 1: FAIL attempt=1/1, job failed", async () => {
    const r = await failOnce({ maxAttempts: 1, retryBaseDelaySec: 10, retryMaxDelaySec: 60 });
    expect(r.lines.some((l) => /^\[translate\] FAIL job=\d+ reason=process_failed attempt=1\/1 ms=\d+ provider=claude-cli requester=- key=cli$/.test(l))).toBe(true);
    expect(r.jobs).toEqual([{ status: "failed", attempts: 1 }]);
  });
  it("maxAttempts 2: RETRY attempt=1/2 next=10s", async () => {
    const r = await failOnce({ maxAttempts: 2, retryBaseDelaySec: 10, retryMaxDelaySec: 60 });
    expect(r.lines.some((l) => /^\[translate\] RETRY job=\d+ reason=process_failed attempt=1\/2 next=10s ms=\d+ provider=claude-cli requester=- key=cli$/.test(l))).toBe(true);
    expect(r.jobs).toEqual([{ status: "queued", attempts: 1 }]);
  });
});

describe("006c chế độ fake không đổi (AC-14)", () => {
  it("không có Deps.translationWorker; seed → poll không gọi translator tới khi drain", async () => {
    const deps = buildDeps("fake");
    expect(deps.translationWorker).toBeUndefined();
    expect(deps.scheduler).toBeUndefined();
    const { harness } = deps;
    const issue = (id: string, n: number) => ({ nodeId: id, repo: "o/r", number: n, url: `https://x/${id}`, title: `t${n}`, body: `b${n}`, assignees: [], updatedAt: "2026-11-03T00:00:00Z" });
    harness!.github.seedIssues([issue("I_1", 1)]);
    await harness!.pollCycle.run();
    harness!.github.seedIssues([issue("I_1", 1), issue("I_2", 2)]);
    await harness!.pollCycle.run();
    expect(harness!.translationWorker.running()).toBe(0);
    expect(deps.storage.raw.prepare("SELECT count(*) n FROM translation").get()).toEqual({ n: 0 });
    expect(deps.storage.raw.prepare("SELECT count(*) n FROM job WHERE status = 'queued'").get()).toEqual({ n: 1 });
    expect(await harness!.translationWorker.drain()).toMatchObject({ ok: 1, remaining: 0 });
  });
});

describe("062 AC-11 nhánh fake", () => {
  it("MemberApiDeps.changeRole; PUT /api/admin/members/:id/role với phiên admin → 200", async () => {
    const deps = buildDeps("fake");
    expect(deps.members.changeRole).toBeDefined();
    const app = createApp(deps);
    const env = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
    const def = (await (await app.request("/__test__/identity/default", { method: "POST" }, env)).json()) as { cookieName: string; token: string };
    const m = deps.storage.raw.prepare("INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES ('bob', 'bob', 'member', 'h', 't', 't')").run();
    const res = await app.request(
      `/api/admin/members/${Number(m.lastInsertRowid)}/role`,
      { method: "PUT", headers: { cookie: `${def.cookieName}=${def.token}`, "content-type": "application/json" }, body: JSON.stringify({ role: "admin" }) },
      env,
    );
    expect(res.status).toBe(200);
    deps.storage.close();
  });
});

describe("006c nhánh thật qua lifecycle (AC-10, AC-11)", () => {
  const SECRETS = ["OWNER-SECRET", "NODE-SECRET", "TITLE-SECRET", "BODY-SECRET", "title:", "body:"];
  async function oneIssue(a: ReturnType<typeof bootQueue>, until: RegExp) {
    a.lifecycle.onListening();
    await waitLine(a.lines, /^\[poll\] BASELINE/);
    a.addIssue();
    a.firePoll();
    await waitLine(a.lines, until);
  }
  const stop = (a: ReturnType<typeof bootQueue>) => {
    a.deps.translationWorker!.stop();
    a.deps.scheduler!.stop();
    a.deps.storage.close();
  };

  it("AC-10 mode ok: START → poll OK new=1 → translate OK; content_translation có bản dịch, không còn job, log không lộ dữ liệu", async () => {
    const a = bootQueue();
    await oneIssue(a, /^\[translate\] OK /);
    const at = (re: RegExp) => a.lines.findIndex((l) => re.test(l));
    expect(a.lines[0]).toBe("[queue] START recovered=0 queued=0 failed=0");
    expect(at(/^\[queue\] START/)).toBeLessThan(at(/^\[poll\] BASELINE/));
    expect(at(/^\[poll\] OK .*new=1/)).toBeLessThan(at(/^\[translate\] OK/));
    expect(a.lines.some((l) => /^\[translate\] OK job=\d+ segments=2 chars=\d+ engine=called attempt=1 ms=\d+ provider=claude-cli requester=- key=cli$/.test(l))).toBe(true);
    const rows = a.deps.storage.raw.prepare("SELECT content_id, text FROM content_translation ORDER BY content_id").all() as Array<{ content_id: string; text: string }>;
    expect(rows.map((r) => r.text)).toEqual(["[vi] BODY-SECRET", "[vi] TITLE-SECRET"]);
    expect(a.deps.storage.raw.prepare("SELECT count(*) n FROM job").get()).toEqual({ n: 0 });
    for (const line of a.lines) for (const secret of SECRETS) expect(line).not.toContain(secret);
    stop(a);
  });

  it("AC-10 mode fail: RETRY reason=process_failed attempt=1/3 next=60s, job queued attempts 1", async () => {
    const a = bootQueue({ cli: { mode: "fail" } });
    await oneIssue(a, /^\[translate\] RETRY /);
    expect(a.lines.some((l) => /^\[translate\] RETRY job=\d+ reason=process_failed attempt=1\/3 next=60s ms=\d+ provider=claude-cli requester=- key=cli$/.test(l))).toBe(true);
    expect(a.deps.storage.raw.prepare("SELECT status, attempts FROM job").all()).toEqual([{ status: "queued", attempts: 1 }]);
    for (const line of a.lines) for (const secret of SECRETS) expect(line).not.toContain(secret);
    stop(a);
  });

  it("AC-10 cấu hình Claude CLI không tồn tại: WAIT not_configured next=1800s, job queued attempts 0", async () => {
    const a = bootQueue({ cli: "missing" });
    await oneIssue(a, /^\[translate\] WAIT /);
    expect(a.lines.some((l) => /^\[translate\] WAIT job=\d+ reason=not_configured next=1800s provider=claude-cli requester=- key=cli$/.test(l))).toBe(true);
    expect(a.deps.storage.raw.prepare("SELECT status, attempts FROM job").all()).toEqual([{ status: "queued", attempts: 0 }]);
    stop(a);
  });

  it("AC-11 tắt khi đang dịch rồi dựng lại: STOP running=1, job vẫn running; START recovered=1, rồi OK attempt=2", async () => {
    const a = bootQueue({ cli: { mode: "slow", delay: 1500 } });
    await oneIssue(a, /^\[poll\] OK /);
    await vi.waitFor(() => expect(a.deps.storage.raw.prepare("SELECT status FROM job").all()).toEqual([{ status: "running" }]), { timeout: 15_000, interval: 25 });
    a.lifecycle.shutdown();
    await vi.waitFor(() => expect(a.exits).toEqual([0]));
    expect(a.lines).toContain("[queue] STOP running=1");
    const b = bootQueue({ initialIssue: true });
    expect(b.deps.storage.raw.prepare("SELECT status, attempts FROM job").all()).toEqual([{ status: "running", attempts: 1 }]);
    b.lifecycle.onListening();
    await waitLine(b.lines, /^\[translate\] OK /);
    expect(b.lines[0]).toBe("[queue] START recovered=1 queued=1 failed=0");
    expect(b.lines.find((l) => l.startsWith("[translate] OK"))).toMatch(/attempt=2 /);
    stop(b);
    // process fake-claude slow của `a` còn chạy sau khi DB đóng: chờ nó kết thúc (worker ghi FAIL) để không để lại process mồ côi.
    await waitLine(a.lines, /^\[translate\] FAIL /);
  });
});

describe("006b AC-B13 tạm dừng bền qua khởi động lại", () => {
  it("translation.queuePaused = 1: START … paused=1, worker không claim job; Bật lại thì dịch", async () => {
    const a = bootQueue();
    a.deps.settings.set("translation.queuePaused", "1");
    a.deps.storage.close();
    const b = bootQueue();
    b.lifecycle.onListening();
    await waitLine(b.lines, /^\[poll\] BASELINE/);
    expect(b.lines[0]).toBe("[queue] START recovered=0 queued=0 failed=0 paused=1");
    b.addIssue();
    b.firePoll();
    await waitLine(b.lines, /^\[poll\] OK /);
    await new Promise((r) => setTimeout(r, 100));
    expect(b.deps.storage.raw.prepare("SELECT status FROM job").all()).toEqual([{ status: "queued" }]);
    expect(b.lines.some((l) => l.startsWith("[translate]"))).toBe(false);
    b.deps.queue.resume();
    await waitLine(b.lines, /^\[translate\] OK /);
    expect(b.lines).toContain("[queue] RESUME");
    b.deps.translationWorker!.stop();
    b.deps.scheduler!.stop();
    b.deps.storage.close();
  });

  it("huỷ qua Deps.queue: job chờ bị xoá, issue không theo dõi (listening = 0), không có TranslationReady", async () => {
    const a = bootQueue();
    a.lifecycle.onListening();
    await waitLine(a.lines, /^\[poll\] BASELINE/);
    a.deps.translationWorker!.stop(); // chỉ poll, không dịch
    a.addIssue();
    a.firePoll();
    await waitLine(a.lines, /^\[poll\] OK /);
    const issueId = (a.deps.storage.raw.prepare("SELECT issue_id FROM job").get() as { issue_id: string }).issue_id;
    expect(a.deps.queue.cancelIssueTranslation(issueId)).toMatchObject({ kind: "ok", cancelledQueued: 1, cancelledRunning: 0 });
    expect(a.deps.storage.raw.prepare("SELECT count(*) n FROM job").get()).toEqual({ n: 0 });
    expect(a.deps.storage.raw.prepare("SELECT listening FROM issue WHERE id = ?").get(issueId)).toEqual({ listening: 0 });
    expect(a.deps.queue.cancelIssueTranslation("khong-co")).toEqual({ kind: "issue_not_found" });
    a.deps.scheduler!.stop();
    a.deps.storage.close();
  });
});

describe("032 nhánh thật: AppAddresses (AC-1, AC-2, AC-14)", () => {
  it("loopback: link mời và toast cùng localhost", () => {
    const a = bootQueue();
    expect(a.deps.networkMode()).toEqual({ kind: "loopback" });
    expect(a.deps.addresses.share()).toBe("http://localhost:4317");
    expect(a.deps.addresses.local()).toBe("http://localhost:4317");
    a.deps.scheduler!.stop();
    a.deps.storage.close();
  });

  it("lan: link mời dùng host đầu, toast vẫn mở localhost", async () => {
    const notifier = new RecordingNotifier();
    const a = bootQueue({ notifier, lan: { enabled: true, hosts: ["Bridge-PC", "192.168.1.20"] } });
    expect(a.deps.networkMode()).toEqual({ kind: "lan", hosts: ["bridge-pc", "192.168.1.20"] });
    expect(a.deps.addresses.share()).toBe("http://bridge-pc:4317");
    expect(a.deps.addresses.local()).toBe("http://localhost:4317");
    a.lifecycle.onListening();
    await waitLine(a.lines, /^\[poll\] BASELINE/);
    a.addIssue();
    a.firePoll();
    await waitLine(a.lines, /^\[toast\] OK /);
    expect(notifier.sent[0]!.openUrl).toBe("http://localhost:4317/issues/I_NODE-SECRET");
    a.lifecycle.shutdown();
    await vi.waitFor(() => expect(a.exits).toEqual([0]));
  });
});

describe("007 nhánh thật: toast issue mới (AC-16, AC-17)", () => {
  async function newIssueToast(a: ReturnType<typeof bootQueue>, until: RegExp) {
    a.lifecycle.onListening();
    await waitLine(a.lines, /^\[poll\] BASELINE/);
    a.addIssue();
    a.firePoll();
    await waitLine(a.lines, until);
  }

  it("AC-17 issue mới -> đúng 1 toast với tên project của fixture; restart trên cùng app.db -> 0 toast mới", async () => {
    const notifier = new RecordingNotifier();
    const a = bootQueue({ notifier });
    await newIssueToast(a, /^\[toast\] OK /);
    expect(a.lines.indexOf("[toast] START pending=0 interrupted=0")).toBeGreaterThan(a.lines.indexOf("[queue] START recovered=0 queued=0 failed=0"));
    expect(notifier.sent).toHaveLength(1);
    expect(notifier.sent[0]).toMatchObject({ title: "[vi] TITLE-SECRET", body: "Issue mới · PROJECT-TITLE" });
    expect(notifier.sent[0]!.openUrl).toBe("http://localhost:4317/issues/I_NODE-SECRET");
    for (const line of a.lines) for (const secret of [...SECRETS_007, "PROJECT-TITLE", "localhost"]) expect(line).not.toContain(secret);
    a.lifecycle.shutdown();
    await vi.waitFor(() => expect(a.exits).toEqual([0]));

    const second = new RecordingNotifier();
    const b = bootQueue({ notifier: second, initialIssue: true });
    b.lifecycle.onListening();
    await waitLine(b.lines, /^\[toast\] START pending=0 interrupted=0$/);
    await waitLine(b.lines, /^\[poll\] OK /);
    await new Promise((r) => setTimeout(r, 100));
    expect(second.sent).toHaveLength(0);
    b.lifecycle.shutdown();
    await vi.waitFor(() => expect(b.exits).toEqual([0]));
  });

  it("AC-16 nền tảng linux: FAIL unsupported_platform, hàng toast failed, job dịch vẫn OK", async () => {
    const a = bootQueue({ platform: "linux" });
    await newIssueToast(a, /^\[toast\] FAIL /);
    expect(a.lines).toContain("[toast] FAIL kind=new_issue reason=unsupported_platform");
    expect(a.lines.some((l) => l.startsWith("[translate] OK"))).toBe(true);
    expect(a.deps.storage.raw.prepare("SELECT status, last_error FROM toast").all()).toEqual([{ status: "failed", last_error: "unsupported_platform" }]);
    a.lifecycle.shutdown();
    await vi.waitFor(() => expect(a.exits).toEqual([0]));
  });
});
const SECRETS_007 = ["OWNER-SECRET", "NODE-SECRET", "TITLE-SECRET", "BODY-SECRET"];

describe("022 nhánh thật chưa có project (AC-3, AC-4, AC-7)", () => {
  function bootNoProject(config: object = {}, ghFixture?: GitHubFixture) {
    writeFileSync(path.join(dir, "config.json"), JSON.stringify({ claudeCliConfig: path.join(dir, "no-such.json"), ...config }));
    const started = startup({ env: { GH_HOST: "ghes.example.test", APP_DATA_DIR: dir }, platform: process.platform, homedir: "/unused", acquireLock: noLock });
    if (!started.ok) throw new Error(started.lines.join("\n"));
    const fake = setupFakeGh(ghFixture ?? ({ project: { owner: "o", ownerType: "org", number: 1 }, statusField: null, items: [] } as unknown as GitHubFixture), "ok", {}, { GH_HOST: "ghes.example.test" });
    const lines: string[] = [];
    const timers: number[] = [];
    const wakes: Array<() => void> = [];
    const deps = buildDeps("real", {
      config: started.config,
      storage: started.storage,
      dataDir: started.dataDir,
      log: (l) => void (l.startsWith("[whats-new] ") || lines.push(l)), // giữ nguyên thứ tự, gồm dòng `[projects] SYNC` (013a AC-5); dòng [whats-new] kiểm ở composition-root.whats-new.wiring.test.ts (125)
      gh: fake.config,
      schedule: (fn, ms) => (timers.push(ms), wakes.push(fn), () => {}),
      translationSchedule: () => () => {},
      port: 4317,
      ghHost: "ghes.example.test",
      configFile: path.join(dir, "config.json"),
      notifier: new RecordingNotifier(),
    });
    const exits: number[] = [];
    const lifecycle = createLifecycle({ deps, log: (l) => lines.push(l), closeServer: () => {}, exit: (c) => exits.push(c) });
    return { deps, lines, timers, wakes, lifecycle, exits, fake };
  }

  // 013b: nhánh thật luôn dựng PollRound + PollScheduler (nằm im khi chưa có project, thức dậy khi AddProject) nên `pollCycle` có mặt.
  it("AC-3 (sửa bởi 013b): có PollCycle và scheduler (nằm im)", () => {
    const a = bootNoProject();
    expect(a.deps.pollCycle).toBeDefined();
    expect(a.deps.scheduler).toBeDefined();
    a.deps.storage.close();
  });

  it("033 AC-12 nhánh thật dựng MemberApiDeps; GET /api/admin/members với phiên admin → 200", async () => {
    const a = bootNoProject();
    expect(a.deps.members.listMembers).toBeDefined();
    expect(a.deps.members.resetMemberPassword).toBeDefined();
    const setup = await a.deps.identity.setUp.setUp("octo-cat", "mat-khau-admin-1");
    if (!setup.ok) throw new Error("setup");
    const res = await createApp(a.deps).request("/api/admin/members", { headers: { cookie: `${a.deps.identity.cookieName}=${setup.sessionToken}` } }, { incoming: { socket: { remoteAddress: "127.0.0.1" } } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { members: Array<{ username: string; role: string }> };
    expect(body.members).toMatchObject([{ username: "octo-cat", role: "admin" }]);
    // đặt lại mật khẩu dùng CryptoTemporaryPasswords: member thật, mật khẩu tạm dạng xxxx-xxxx-xxxx-xxxx
    const m = a.deps.storage.raw.prepare("INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES ('bob', 'bob', 'member', 'h', 't', 't')").run();
    const reset = await a.deps.members.resetMemberPassword.reset(1, Number(m.lastInsertRowid));
    expect(reset).toMatchObject({ ok: true, temporaryPassword: expect.stringMatching(/^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/) });
    a.deps.storage.close();
  });

  it("093 AC-13 nhánh thật nối bộ rule (Logging Rules): GET/PUT /api/worklog-assistant/rules với phiên admin → 200, lưu vào app.db", async () => {
    const a = bootNoProject();
    const setup = await a.deps.identity.setUp.setUp("octo-cat", "mat-khau-admin-1");
    if (!setup.ok) throw new Error("setup");
    const app = createApp(a.deps);
    const headers = { cookie: `${a.deps.identity.cookieName}=${setup.sessionToken}` };
    const socket = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
    const get = await app.request("/api/worklog-assistant/rules", { headers }, socket);
    expect([get.status, await get.json()]).toEqual([200, { ruleSet: null }]);
    const rows = [{ project: "Core", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: [], repos: [], keywords: [] } }];
    const put = await app.request("/api/worklog-assistant/rules", { method: "PUT", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ baseVersion: null, rows }) }, socket);
    expect(put.status).toBe(200);
    expect(((await put.json()) as { changed: boolean; ruleSet: { version: number } })).toMatchObject({ changed: true, ruleSet: { version: 1 } });
    expect(a.deps.storage.raw.prepare("SELECT COUNT(*) AS n FROM logging_rule_set_version").get()).toEqual({ n: 1 });
    a.deps.storage.close();
  });

  it("062 AC-11 nhánh thật: MemberApiDeps.changeRole; PUT /api/admin/members/:id/role với phiên admin → 200", async () => {
    const a = bootNoProject();
    expect(a.deps.members.changeRole).toBeDefined();
    const setup = await a.deps.identity.setUp.setUp("octo-cat", "mat-khau-admin-1");
    if (!setup.ok) throw new Error("setup");
    const m = a.deps.storage.raw.prepare("INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES ('bob', 'bob', 'member', 'h', 't', 't')").run();
    const res = await createApp(a.deps).request(
      `/api/admin/members/${Number(m.lastInsertRowid)}/role`,
      { method: "PUT", headers: { cookie: `${a.deps.identity.cookieName}=${setup.sessionToken}`, "content-type": "application/json" }, body: JSON.stringify({ role: "admin" }) },
      { incoming: { socket: { remoteAddress: "127.0.0.1" } } },
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as { member: { role: string } }).member.role).toBe("admin");
    a.deps.storage.close();
  });

  it("AC-4: onListening in đúng một dòng IDLE, không gọi gh scan/details, không PollRecord, hẹn giờ không chạy gì; shutdown exit 0", async () => {
    const a = bootNoProject();
    const scan = vi.spyOn(a.deps.github, "scanProject");
    const details = vi.spyOn(a.deps.github, "fetchIssueDetails");
    a.lifecycle.onListening();
    await waitLine(a.lines, /^\[check\]/);
    expect(a.lines.filter((l) => l.startsWith("[poll]"))).toEqual(["[poll] IDLE no_project"]);
    expect(a.lines[0]).toBe("[projects] SYNC active=0 added=0 updated=0 removed=0");
    expect(a.lines[1]).toBe("[ai-secrets] STATE baseUrl=not_set appKey=not_set"); // 067: nhánh thật luôn in trạng thái kho bí mật AI
    expect(a.lines[2]).toBe("[queue] START recovered=0 queued=0 failed=0");
    expect(scan).not.toHaveBeenCalled();
    expect(details).not.toHaveBeenCalled();
    expect(a.timers).toEqual([]);
    expect(a.deps.queries.status.get().poll).toMatchObject({ last: null, configured: false, overdue: false });
    expect(a.deps.storage.raw.prepare("SELECT count(*) n FROM setting WHERE key = 'tracking.lastPoll'").get()).toEqual({ n: 0 });
    a.lifecycle.shutdown();
    await vi.waitFor(() => expect(a.exits).toEqual([0]));
    expect(a.lines.filter((l) => l.startsWith("[poll]"))).toEqual(["[poll] IDLE no_project"]);
  });

  it("013a AC-5: hai project: một dòng SYNC trước dòng [poll] đầu, vòng đầu hai dòng BASELINE project=1 rồi project=2", async () => {
    const a = bootNoProject({ projects: [{ owner: "o", number: 1 }, { owner: "o", number: 2 }] });
    expect(a.lines).toEqual(["[projects] SYNC active=2 added=2 updated=0 removed=0", "[ai-secrets] STATE baseUrl=not_set appKey=not_set"]);
    a.deps.scheduler!.start();
    await waitLine(a.lines, /^\[poll\] BASELINE project=2 /);
    const polls = a.lines.filter((l) => l.startsWith("[poll]"));
    expect(polls[0]).toMatch(/^\[poll\] BASELINE project=1 /);
    expect(polls[1]).toMatch(/^\[poll\] BASELINE project=2 /);
    expect(a.lines.filter((l) => l.startsWith("[projects]"))).toHaveLength(1);
    expect(a.lines.findIndex((l) => l.startsWith("[projects]"))).toBeLessThan(a.lines.findIndex((l) => l.startsWith("[poll]")));
    expect(a.lines.join("\n")).not.toMatch(/owner/i);
    a.deps.scheduler!.stop();
    a.deps.storage.close();
  });

  it("013a AC-5: DB có project config cũ mà config.json là {} → removed=1, poller nằm im, onboarding hasProject false", () => {
    const first = bootNoProject({ project: { owner: "o", number: 1 } });
    expect(first.lines[0]).toBe("[projects] SYNC active=1 added=1 updated=0 removed=0");
    first.deps.storage.close();
    const second = bootNoProject();
    expect(second.lines).toEqual(["[projects] SYNC active=0 added=0 updated=0 removed=1", "[ai-secrets] STATE baseUrl=not_set appKey=not_set"]);
    expect(second.deps.pollCycle).toBeDefined(); // 013b: luôn dựng; nằm im do scheduler
    expect(second.deps.queries.onboarding.get().hasProject).toBe(false);
    second.deps.storage.close();
  });

  it("105 AC-9: khởi động chạy bù chỉ mục mention một lần, một dòng [tracking] (chỉ số) sau SYNC, trước poller; lần sau không in", () => {
    const first = bootNoProject({ project: { owner: "o", number: 1 } });
    const raw = first.deps.storage.raw;
    raw.prepare("INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded) VALUES ('I', 'org:o/1', 't', 0, 1)").run();
    raw.prepare("INSERT INTO content (id, issue_id, kind, gh_id, author, text, hash, gh_created_at, gh_updated_at) VALUES ('comment:c', 'I', 'comment', 'c', 'x', '@dn-github', 'h', 't', 't')").run();
    first.deps.storage.close();
    const second = bootNoProject({ project: { owner: "o", number: 1 } });
    expect(second.lines.slice(0, 2)).toEqual(["[projects] SYNC active=1 added=0 updated=0 removed=0", "[tracking] MENTIONS_INDEXED count=1"]);
    expect(second.lines.join("\n")).not.toMatch(/dn-github/);
    expect(second.deps.storage.raw.prepare("SELECT mentions FROM content").get()).toEqual({ mentions: '["dn-github"]' });
    second.deps.storage.close();
    const third = bootNoProject({ project: { owner: "o", number: 1 } });
    expect(third.lines.some((l) => l.startsWith("[tracking]"))).toBe(false);
    third.deps.storage.close();
  });

  it("229 AC-2: issue đã đóng từ trước được đặt 'Đóng từ lúc' ở lần khởi động đầu, lần sau giữ nguyên và không in", () => {
    const first = bootNoProject({ project: { owner: "o", number: 1 } });
    first.deps.storage.raw.prepare("INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded) VALUES ('I', 'org:o/1', 't', 1, 1)").run();
    first.deps.storage.close();
    const since = (deps: typeof first.deps) => (deps.storage.raw.prepare("SELECT closed_since FROM issue").get() as { closed_since: string | null }).closed_since;
    const second = bootNoProject({ project: { owner: "o", number: 1 } });
    expect(second.lines).toContain("[tracking] CLOSED_SINCE_STARTED count=1");
    const at = since(second.deps);
    expect(at).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
    second.deps.storage.close();
    const third = bootNoProject({ project: { owner: "o", number: 1 } });
    expect(third.lines.some((l) => l.startsWith("[tracking]"))).toBe(false);
    expect(since(third.deps)).toBe(at);
    third.deps.storage.close();
  });

  it("AC-7 nhánh thật: onboarding theo AppConfig.project và configFile tuyệt đối", () => {
    const a = bootNoProject();
    expect(a.deps.queries.onboarding.get()).toEqual({ hasProject: false, configFile: path.join(dir, "config.json") });
    a.deps.storage.close();
  });

  it("có project: hành vi như cũ, không dòng IDLE, hasProject = true", async () => {
    const a = bootNoProject({ project: { owner: "o", number: 1 } });
    expect(a.deps.pollCycle).toBeDefined();
    expect(a.deps.queries.onboarding.get().hasProject).toBe(true);
    a.deps.scheduler!.start();
    await waitLine(a.lines, /^\[poll\] /);
    expect(a.lines.some((l) => l.includes("IDLE"))).toBe(false);
    a.deps.scheduler!.stop();
    a.deps.storage.close();
  });

  describe("013b AC-9: thêm project khi đang nằm im", () => {
    const P2 = { owner: "fake", ownerType: "org", number: 2 } as const;
    const board: GitHubFixture = {
      project: { ...P2, title: "Bảng thứ hai" },
      statusField: null,
      items: [1, 2].map((n) => ({
        kind: "issue" as const,
        issue: { nodeId: `I_${n}`, repo: "o/r", number: n, url: `https://x/${n}`, title: `t${n}`, body: `b${n}`, assignees: [], updatedAt: "2026-11-03T00:00:00Z", comments: [] },
      })),
    };
    const URL_P2 = "https://ghes.example.test/orgs/fake/projects/2";
    const ALL = { kind: "all" } as const;
    const ADMIN = { userId: 1, scope: ALL };

    it("SYNC rồi đúng một IDLE; addProject -> ADD rồi BASELINE ngay (không chờ hẹn giờ), không fetchIssueDetails, không job, không toast", async () => {
      const a = bootNoProject({}, board);
      const details = vi.spyOn(a.deps.github, "fetchIssueDetails");
      a.lifecycle.onListening();
      await waitLine(a.lines, /^\[check\]/);
      expect(a.lines.filter((l) => /^\[(projects|poll)\]/.test(l))).toEqual(["[projects] SYNC active=0 added=0 updated=0 removed=0", "[poll] IDLE no_project"]);
      expect(a.deps.pollCycle).toBeDefined();
      expect(a.timers).toEqual([]);

      const inspected = await a.deps.inspectProject(URL_P2, ALL);
      expect(inspected.kind).toBe("ok");
      expect(a.lines.filter((l) => l.startsWith("[projects] INSPECT"))).toHaveLength(1);
      expect(a.lines.find((l) => l.startsWith("[projects] INSPECT"))).toMatch(/^\[projects\] INSPECT OK fields=0 items=2 ms=\d+$/);

      const added = a.deps.addProject({ url: URL_P2, statusField: null, closedStatuses: [] }, ADMIN);
      expect(added).toEqual({ kind: "added", seq: 1, reactivated: false });
      await waitLine(a.lines, /^\[poll\] BASELINE project=1 issues=2 /);
      const logs = a.lines.filter((l) => /^\[(projects|poll)\]/.test(l) && !l.includes("INSPECT"));
      expect(logs.slice(0, 4).map((l) => l.split(" ").slice(0, 3).join(" "))).toEqual([
        "[projects] SYNC active=0",
        "[poll] IDLE no_project",
        "[projects] ADD project=1",
        "[poll] BASELINE project=1",
      ]);
      expect(a.lines).toContain("[projects] ADD project=1 reactivated=0 by=1");
      expect(details).not.toHaveBeenCalled();
      const count = (t: string) => (a.deps.storage.raw.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n;
      expect([count("job"), count("toast")]).toEqual([0, 0]);
      expect(a.deps.queries.onboarding.get().hasProject).toBe(true);

      // Thêm lại / URL sai: một dòng mỗi lần, không wake thêm vòng.
      expect(a.deps.addProject({ url: URL_P2, statusField: null, closedStatuses: [] }, ADMIN)).toEqual({ kind: "already_tracked", seq: 1, source: "app" });
      expect(a.lines).toContain("[projects] ADD DUPLICATE project=1");
      await a.deps.inspectProject(URL_P2, ALL);
      expect(a.lines).toContain("[projects] INSPECT DUPLICATE project=1");
      expect(a.lines.join("\n")).not.toMatch(/fake\/2|Bảng thứ hai|ghes\.example/);
      a.lifecycle.shutdown();
      await vi.waitFor(() => expect(a.exits).toEqual([0]));
    });

    it("118 AC-11 nhánh thật: member có owner được phép thêm board qua deps.addProject → được cấp đúng board đó", async () => {
      const a = bootNoProject({}, board);
      a.lifecycle.onListening();
      await waitLine(a.lines, /^\[poll\] IDLE no_project/);
      expect(a.deps.memberProjectOwners.set(["fake"])).toMatchObject({ ok: true });
      const accounts = new SqliteUserAccountRepository(a.deps.storage);
      const access = new SqliteUserAccessRepository(a.deps.storage);
      const member = accounts.add({ username: "m7", usernameKey: "m7", role: "member", passwordHash: "h", createdAt: "2026-12-01T00:00:00.000Z" }).id;
      access.replaceGrants(member, [{ tool: "translator", projects: [] }], "2026-12-01T00:00:00.000Z");
      const added = a.deps.addProject({ url: URL_P2, statusField: null, closedStatuses: [] }, { userId: member, scope: { kind: "only", projectIds: new Set<string>() } });
      expect(added).toMatchObject({ kind: "added" });
      expect(access.grantsOf(member)).toEqual([{ tool: "translator", projects: ["org:fake/2"] }]);
      await waitLine(a.lines, /^\[poll\] BASELINE project=1 /);
      a.lifecycle.shutdown();
      await vi.waitFor(() => expect(a.exits).toEqual([0]));
    });

    it("120a AC-11 nhánh thật: deps.removeProject gọi handler của Translation, Notification, Identity; dòng REMOVE có số thu hồi", async () => {
      const a = bootNoProject({}, board);
      a.lifecycle.onListening();
      await waitLine(a.lines, /^\[poll\] IDLE no_project/);
      const db = a.deps.storage;
      const T = "2026-12-01T00:00:00.000Z";
      const accounts = new SqliteUserAccountRepository(db);
      const access = new SqliteUserAccessRepository(db);
      const admin = accounts.add({ username: "boss", usernameKey: "boss", role: "admin", passwordHash: "h", createdAt: T }).id;
      const m7 = accounts.add({ username: "m7", usernameKey: "m7", role: "member", passwordHash: "h", createdAt: T }).id;
      const m8 = accounts.add({ username: "m8", usernameKey: "m8", role: "member", passwordHash: "h", createdAt: T }).id;
      access.replaceGrants(m7, [{ tool: "translator", projects: [] }], T);
      access.replaceGrants(m8, [{ tool: "translator", projects: [] }], T);
      expect(a.deps.memberProjectOwners.set(["fake"])).toMatchObject({ ok: true });
      expect(a.deps.addProject({ url: URL_P2, statusField: null, closedStatuses: [] }, { userId: m7, scope: { kind: "only", projectIds: new Set<string>() } })).toMatchObject({ kind: "added", seq: 1 });
      await waitLine(a.lines, /^\[poll\] BASELINE project=1 issues=2 /);
      access.replaceGrants(m8, [{ tool: "translator", projects: ["org:fake/2"] }], T);
      const invites = new SqliteInviteRepository(db);
      const link = invites.add({ token: "tok-120a", grants: [{ tool: "translator", projects: ["org:fake/2"] }], createdBy: admin, createdAt: T, expiresAt: null });
      new SqliteTranslationJobRepository(db).enqueue({ projectId: "org:fake/2", issueId: "I_1", contentIds: ["title:I_1"], reason: "new_issue", occurredAt: T });
      db.raw.prepare("INSERT INTO content_translation (content_id, issue_id, source_hash, text, model, translated_at) VALUES ('title:I_1', 'I_1', 'h', 'bản dịch', NULL, ?)").run(T);
      new SqliteToastRepository(db).recordIfAbsent({ projectId: "org:fake/2", issueId: "I_1", kind: "new_issue", at: T });
      const count = (sql: string) => (db.raw.prepare(sql).get() as { n: number }).n;

      const m7Scope = { userId: m7, scope: { kind: "only", projectIds: new Set(["org:fake/2"]) } } as const;
      expect(a.deps.previewProjectRemoval(1, m7Scope)).toEqual({ kind: "denied", seq: 1, title: "Bảng thứ hai", reason: "shared_with_others" });
      expect(a.deps.removeProject(1, m7Scope)).toEqual({ kind: "denied", reason: "shared_with_others", seq: 1 });
      expect(a.lines).toContain(`[projects] REMOVE DENIED reason=shared_with_others project=1 by=${m7}`);
      expect(a.deps.previewProjectRemoval(1, { userId: admin, scope: ALL })).toEqual({ kind: "ok", seq: 1, title: "Bảng thứ hai", purge: 2, keep: 0, memberCount: 2 });

      expect(a.deps.removeProject(1, { userId: admin, scope: ALL })).toEqual({ kind: "removed", seq: 1, purged: 2, kept: 0 });
      expect(a.lines).toContain(`[projects] REMOVE project=1 by=${admin} purged=2 kept=0 grants=2 invites=1`);
      expect(count("SELECT count(*) AS n FROM job")).toBe(0);
      expect(count("SELECT count(*) AS n FROM content_translation")).toBe(0);
      expect(count("SELECT count(*) AS n FROM toast")).toBe(0);
      expect(count("SELECT count(*) AS n FROM issue")).toBe(0);
      expect(count("SELECT count(*) AS n FROM user_project_grant")).toBe(0);
      expect(invites.findById(link)?.grants).toEqual([{ tool: "translator", projects: [] }]);
      expect(a.deps.removeProject(1, { userId: admin, scope: ALL })).toEqual({ kind: "project_not_found" });
      expect(a.lines).toContain(`[projects] REMOVE NOT_FOUND by=${admin}`);
      expect(a.lines.filter((l) => l.startsWith("[projects] REMOVE")).join("\n")).not.toMatch(/fake\/2|Bảng thứ hai|ghes\.example/);
      a.lifecycle.shutdown();
      await vi.waitFor(() => expect(a.exits).toEqual([0]));
    });

    it("018 nhánh thật: tạm dừng thì vòng quét bỏ qua board; quét lại đánh thức poller một lần và quét bù ngay", async () => {
      const a = bootNoProject({}, board);
      a.lifecycle.onListening();
      await waitLine(a.lines, /^\[poll\] IDLE no_project/);
      const admin = new SqliteUserAccountRepository(a.deps.storage).add({ username: "boss", usernameKey: "boss", role: "admin", passwordHash: "h", createdAt: "2026-12-01T00:00:00.000Z" }).id;
      a.deps.addProject({ url: URL_P2, statusField: null, closedStatuses: [] }, { userId: admin, scope: ALL });
      await waitLine(a.lines, /^\[poll\] BASELINE project=1 /);
      const wake = vi.spyOn(a.deps.scheduler as unknown as { wake(): void }, "wake");
      expect(a.deps.setBoardScan(1, true, admin)).toMatchObject({ kind: "ok", changed: true });
      expect(wake).not.toHaveBeenCalled();
      expect(a.deps.setBoardScan(1, false, admin)).toMatchObject({ scan: { state: "catching_up" } });
      a.deps.setBoardScan(1, false, admin);
      a.deps.setBoardScan(9, false, admin);
      expect(wake).toHaveBeenCalledTimes(1);
      await waitLine(a.lines, /^\[poll\] OK project=1 .* catchUp=1 /);
      expect(a.lines.filter((l) => l.startsWith("[projects] SCAN"))).toEqual([
        `[projects] SCAN project=1 state=paused changed=1 by=${admin}`,
        `[projects] SCAN project=1 state=catching_up changed=1 by=${admin}`,
        `[projects] SCAN project=1 state=catching_up changed=0 by=${admin}`,
        `[projects] SCAN NOT_FOUND by=${admin}`,
      ]);
      a.lifecycle.shutdown();
      await vi.waitFor(() => expect(a.exits).toEqual([0]));
    });

    it("120b AC-11, AC-12 nhánh thật: deps.changeCloseRule/inspectCloseRule đọc người xem từ Identity, in dòng CLOSE_RULE, wake() đúng một lần khi changed", async () => {
      const a = bootNoProject({}, board);
      a.lifecycle.onListening();
      await waitLine(a.lines, /^\[poll\] IDLE no_project/);
      const T = "2026-12-01T00:00:00.000Z";
      const accounts = new SqliteUserAccountRepository(a.deps.storage);
      const access = new SqliteUserAccessRepository(a.deps.storage);
      const admin = accounts.add({ username: "boss", usernameKey: "boss", role: "admin", passwordHash: "h", createdAt: T }).id;
      const m7 = accounts.add({ username: "m7", usernameKey: "m7", role: "member", passwordHash: "h", createdAt: T }).id;
      const m8 = accounts.add({ username: "m8", usernameKey: "m8", role: "member", passwordHash: "h", createdAt: T }).id;
      access.replaceGrants(m7, [{ tool: "translator", projects: [] }], T);
      access.replaceGrants(m8, [{ tool: "translator", projects: [] }], T);
      expect(a.deps.memberProjectOwners.set(["fake"])).toMatchObject({ ok: true });
      expect(a.deps.addProject({ url: URL_P2, statusField: "Status", closedStatuses: ["Done"] }, { userId: m7, scope: { kind: "only", projectIds: new Set<string>() } })).toMatchObject({ kind: "added", seq: 1 });
      await waitLine(a.lines, /^\[poll\] BASELINE project=1 /);
      const wake = vi.spyOn(a.deps.scheduler as unknown as { wake(): void }, "wake");
      const m7Scope = { userId: m7, scope: { kind: "only", projectIds: new Set(["org:fake/2"]) } } as const;
      const closeRuleLines = () => a.lines.filter((l) => l.startsWith("[projects] CLOSE_RULE"));

      expect(await a.deps.inspectCloseRule(1, m7Scope)).toMatchObject({ kind: "ok", seq: 1, rule: { statusField: "Status", closedStatuses: ["Done"] } });
      expect(a.deps.changeCloseRule(1, { statusField: "Status", closedStatuses: ["Done"] }, m7Scope)).toMatchObject({ kind: "changed", changed: false });
      expect(wake).not.toHaveBeenCalled();
      expect(a.deps.changeCloseRule(1, { statusField: null, closedStatuses: ["Done"] }, m7Scope)).toEqual({ kind: "invalid", reason: "closed_without_field" });
      expect(a.deps.changeCloseRule(9, { statusField: null, closedStatuses: [] }, m7Scope)).toEqual({ kind: "project_not_found" });
      expect(wake).not.toHaveBeenCalled();
      expect(a.deps.changeCloseRule(1, { statusField: "Status", closedStatuses: ["Done", "Verified"] }, m7Scope)).toMatchObject({ kind: "changed", changed: true });
      expect(wake).toHaveBeenCalledTimes(1);

      // Người xem đọc từ Identity: m8 được cấp board → người thêm bị từ chối; admin vẫn sửa được.
      access.replaceGrants(m8, [{ tool: "translator", projects: ["org:fake/2"] }], T);
      expect(await a.deps.inspectCloseRule(1, m7Scope)).toEqual({ kind: "denied", reason: "shared_with_others", seq: 1 });
      expect(a.deps.changeCloseRule(1, { statusField: null, closedStatuses: [] }, m7Scope)).toEqual({ kind: "denied", reason: "shared_with_others", seq: 1 });
      expect(wake).toHaveBeenCalledTimes(1);
      expect(a.deps.changeCloseRule(1, { statusField: null, closedStatuses: [] }, { userId: admin, scope: ALL })).toMatchObject({ kind: "changed", changed: true });
      expect(wake).toHaveBeenCalledTimes(2);

      expect(closeRuleLines()).toEqual([
        `[projects] CLOSE_RULE INSPECT OK project=1 by=${m7}`,
        `[projects] CLOSE_RULE project=1 by=${m7} field=set closed=1 changed=false`,
        `[projects] CLOSE_RULE INVALID reason=closed_without_field by=${m7}`,
        `[projects] CLOSE_RULE NOT_FOUND by=${m7}`,
        `[projects] CLOSE_RULE project=1 by=${m7} field=set closed=2 changed=true`,
        `[projects] CLOSE_RULE INSPECT DENIED reason=shared_with_others project=1 by=${m7}`,
        `[projects] CLOSE_RULE DENIED reason=shared_with_others project=1 by=${m7}`,
        `[projects] CLOSE_RULE project=1 by=${admin} field=none closed=0 changed=true`,
      ]);
      // Lỗi GitHub có mã → FAIL reason=<mã>; lỗi lạ → FAIL reason=internal và ném tiếp.
      vi.spyOn(a.deps.github, "describeProject").mockRejectedValueOnce(new Error("boom"));
      await expect(a.deps.inspectCloseRule(1, { userId: admin, scope: ALL })).rejects.toThrow("boom");
      expect(a.lines).toContain(`[projects] CLOSE_RULE INSPECT FAIL reason=internal by=${admin}`);
      expect(closeRuleLines().join("\n")).not.toMatch(/fake\/2|Bảng thứ hai|ghes\.example|Status|Done|Verified/);
      a.lifecycle.shutdown();
      await vi.waitFor(() => expect(a.exits).toEqual([0]));
    });

    it("119 AC-9, AC-11 nhánh thật: deps.selfGrantProject cấp board qua Identity, in dòng SELF_GRANT; deps.setProjectRestricted in dòng RESTRICTED", async () => {
      const a = bootNoProject({}, board);
      a.lifecycle.onListening();
      await waitLine(a.lines, /^\[poll\] IDLE no_project/);
      const T = "2026-12-01T00:00:00.000Z";
      const accounts = new SqliteUserAccountRepository(a.deps.storage);
      const access = new SqliteUserAccessRepository(a.deps.storage);
      const admin = accounts.add({ username: "boss", usernameKey: "boss", role: "admin", passwordHash: "h", createdAt: T }).id;
      const m7 = accounts.add({ username: "m7", usernameKey: "m7", role: "member", passwordHash: "h", createdAt: T }).id;
      access.replaceGrants(m7, [{ tool: "translator", projects: [] }], T);
      expect(a.deps.memberProjectOwners.set(["fake"])).toMatchObject({ ok: true });
      // Admin thêm board → không hạn chế (D-1).
      expect(a.deps.addProject({ url: URL_P2, statusField: "Status", closedStatuses: ["Done"] }, { userId: admin, scope: ALL })).toMatchObject({ kind: "added", seq: 1 });
      await waitLine(a.lines, /^\[poll\] BASELINE project=1 /);
      const none = { userId: m7, scope: { kind: "only", projectIds: new Set<string>() } } as const;
      const lines = () => a.lines.filter((l) => l.startsWith("[projects] SELF_GRANT") || l.startsWith("[projects] RESTRICTED"));

      expect(a.deps.setProjectRestricted(1, true, admin)).toEqual({ kind: "ok", seq: 1, restricted: true });
      expect(a.deps.selfGrantProject(URL_P2, none)).toEqual({ kind: "tracked_not_granted", seq: 1 });
      expect(a.deps.setProjectRestricted(1, false, admin)).toEqual({ kind: "ok", seq: 1, restricted: false });
      expect(a.deps.setProjectRestricted(9, true, admin)).toEqual({ kind: "project_not_found" });
      expect(a.deps.selfGrantProject(URL_P2, none)).toEqual({ kind: "granted", seq: 1 });
      expect(access.grantsOf(m7)).toEqual([{ tool: "translator", projects: ["org:fake/2"] }]);
      expect(a.deps.selfGrantProject("không phải url", none)).toMatchObject({ kind: "invalid" });

      expect(lines()).toEqual([
        `[projects] RESTRICTED project=1 value=1 by=${admin}`,
        `[projects] SELF_GRANT DENIED reason=restricted project=1 by=${m7}`,
        `[projects] RESTRICTED project=1 value=0 by=${admin}`,
        `[projects] RESTRICTED NOT_FOUND by=${admin}`,
        `[projects] SELF_GRANT project=1 by=${m7}`,
        `[projects] SELF_GRANT DENIED reason=invalid by=${m7}`,
      ]);
      // Lỗi lạ trong use case → in SELF_GRANT FAIL reason=internal và ném tiếp.
      vi.spyOn(SelfGrantProject.prototype, "run").mockImplementationOnce(() => {
        throw new Error("boom");
      });
      expect(() => a.deps.selfGrantProject(URL_P2, none)).toThrow("boom");
      expect(lines().at(-1)).toBe(`[projects] SELF_GRANT FAIL reason=internal by=${m7}`);
      expect(lines().join("\n")).not.toMatch(/fake\/2|Bảng thứ hai|ghes\.example/);
      a.lifecycle.shutdown();
      await vi.waitFor(() => expect(a.exits).toEqual([0]));
    });

    it("inspectProject lỗi GitHub in INSPECT FAIL reason=<mã>; lỗi lạ in reason=internal và ném tiếp", async () => {
      const a = bootNoProject({}, board);
      const missing = await a.deps.inspectProject("https://ghes.example.test/orgs/fake/projects/9", ALL);
      expect(missing).toEqual({ kind: "github_failed", reason: "project_not_found" });
      expect(a.lines).toContain("[projects] INSPECT FAIL reason=project_not_found");
      vi.spyOn(a.deps.github, "describeProject").mockRejectedValue(new Error("boom"));
      await expect(a.deps.inspectProject(URL_P2, ALL)).rejects.toThrow("boom");
      expect(a.lines).toContain("[projects] INSPECT FAIL reason=internal");
      a.deps.storage.close();
    });
  });
});

describe("029 AC-9 tích hợp: SetUpFirstAdmin thật + AdoptLocalViewingProject (fake, SQLite thật)", () => {
  const PASSWORD = "mat-khau-admin-1";
  const viewers = (d: Deps) => d.storage.raw.prepare("SELECT viewer_id AS v, project_id AS p FROM viewing_project ORDER BY viewer_id").all() as Array<{ v: string; p: string }>;
  const accountCount = (d: Deps) => (d.storage.raw.prepare("SELECT count(*) AS n FROM user_account").get() as { n: number }).n;

  /** Fake không có tài khoản, hai project, người xem `local` đã chọn project seq 2. */
  function seeded(): Deps {
    const deps = buildDeps("fake");
    deps.storage.raw.exec("DELETE FROM user_session; DELETE FROM user_account; DELETE FROM sqlite_sequence WHERE name = 'user_account'");
    deps.harness!.projects.sync([
      { owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [] },
      { owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: [] },
    ]);
    expect(deps.selectViewingProject("local", 2, { kind: "all" })).toMatchObject({ kind: "ok" });
    return deps;
  }

  it("thiết lập admin: hàng local chuyển thành user:<id>, cùng project; một tài khoản + một phiên", async () => {
    const deps = seeded();
    const before = viewers(deps);
    expect(before.map((r) => r.v)).toEqual(["local"]);
    const result = await deps.identity.setUp.setUp("octo-cat", PASSWORD);
    expect(result).toMatchObject({ ok: true, userId: 1 });
    expect(viewers(deps)).toEqual([{ v: "user:1", p: before[0]!.p }]);
    expect(accountCount(deps)).toBe(1);
    expect(deps.queries.viewingProject.get({ viewer: "user:1", scope: { kind: "all" } })).toMatchObject({ project: { seq: 2 } });
  });

  it("handler ném lỗi → SetUpFirstAdmin rollback: không tài khoản, không phiên, hàng local nguyên vẹn", async () => {
    const deps = seeded();
    deps.storage.raw.exec("ALTER TABLE viewing_project RENAME TO viewing_project_gone"); // adoptViewingProject sẽ ném
    await expect(deps.identity.setUp.setUp("octo-cat", PASSWORD)).rejects.toThrow();
    expect(accountCount(deps)).toBe(0);
    expect((deps.storage.raw.prepare("SELECT count(*) AS n FROM user_session").get() as { n: number }).n).toBe(0);
    expect(deps.identity.authState.current()).toBe("setup_required");
    deps.storage.raw.exec("ALTER TABLE viewing_project_gone RENAME TO viewing_project");
    expect(viewers(deps).map((r) => r.v)).toEqual(["local"]);
  });
});

describe("052 nguồn tín hiệu thay đổi (AC-13, AC-5 phần người nhận)", () => {
  it("handler bus: mỗi event phát đúng tập chủ đề của bảng D-3", async () => {
    const { InProcessEventBus } = await import("./shared/infrastructure/events/in-process-event-bus.ts");
    const { wireTranslatorSignals } = await import("./composition-root.ts");
    const bus = new InProcessEventBus();
    const got: string[][] = [];
    wireTranslatorSignals(bus, { signal: (topics) => void got.push([...topics]) });
    const at = "2026-12-09T00:00:00.000Z";
    bus.publish([{ type: "IssueDiscovered", projectId: "p", issueId: "i", occurredAt: at } as never]);
    bus.publish([{ type: "ContentChanged", projectId: "p", issueId: "i", contentId: "c", reason: "edited", occurredAt: at } as never]);
    bus.publish([{ type: "IssueTranslationCancelled", projectId: "p", issueId: "i", occurredAt: at }]);
    bus.publish([{ type: "TranslationReady", projectId: "p", issueId: "i", contents: [], occurredAt: at }]);
    expect(got).toEqual([
      ["translator.issues", "translator.queue"],
      ["translator.issues", "translator.queue"],
      ["translator.issues", "translator.queue"],
      ["translator.issues", "translator.unread", "translator.queue", "translator.status"],
    ]);
  });

  it("105 AC-12: IssueAssigneesChanged (kể cả chỉ removed) → translator.issues không đích, không translator.unread", async () => {
    const { InProcessEventBus } = await import("./shared/infrastructure/events/in-process-event-bus.ts");
    const { wireTranslatorSignals } = await import("./composition-root.ts");
    const bus = new InProcessEventBus();
    const got: string[][] = [];
    wireTranslatorSignals(bus, { signal: (topics, target) => void got.push([...topics, ...(target === undefined ? [] : ["target"])]) });
    const at = "2026-12-15T00:00:00.000Z";
    bus.publish([{ type: "IssueAssigneesChanged", projectId: "p", issueId: "i", added: ["a"], removed: [], occurredAt: at }]);
    bus.publish([{ type: "IssueAssigneesChanged", projectId: "p", issueId: "i", added: [], removed: ["a"], occurredAt: at }]);
    expect(got).toEqual([["translator.issues"], ["translator.issues"]]);
  });

  it("vòng poll (cả nhánh fake) phát issues, projects, queue, status, kể cả khi FAIL", async () => {
    const deps = buildDeps("fake");
    const spy = vi.spyOn(deps.pushHub, "signal");
    deps.harness!.github.failNext(1, "network");
    await deps.harness!.pollCycle.run();
    expect(spy).toHaveBeenCalledWith(["translator.issues", "translator.projects", "translator.queue", "translator.status"]);
  });

  it("khai báo chủ đề: 5 chủ đề translator, 3 chủ đề admin, app.session, app.messages (223), worklog-assistant.reminder (092)", () => {
    const deps = buildDeps("fake");
    expect(deps.pushHub.topicsOf("translator")).toEqual(["translator.issues", "translator.projects", "translator.unread", "translator.queue", "translator.status"]);
    expect(deps.pushHub.topicsOf("admin")).toEqual(["admin.members", "admin.invites", "admin.aiSettings"]);
    expect(deps.pushHub.topicsOf("app")).toEqual(["app.session", "app.messages"]);
    expect(deps.pushHub.topicsOf("worklog-assistant")).toEqual(["worklog-assistant.reminder"]);
  });

  it("092 (D-7, AC-16) worklog-assistant.reminder: người có tool worklog-assistant (và admin) nhận; tín hiệu có đích chỉ tới người đó", () => {
    vi.useFakeTimers();
    try {
      const deps = buildDeps("fake");
      const hub = deps.pushHub;
      const writes = (access: import("./contexts/identity-access/domain/tool-access.ts").UserAccess, userId: number) => {
        const out: string[] = [];
        hub.open({ userId, username: `u${userId}`, role: access.kind === "full" ? "admin" : "member", access, sessionTokenHash: `h${userId}` }, { write: (c) => void out.push(c), close: () => {} });
        return out;
      };
      const topicsOf = (w: string[]) => w.filter((c) => c.startsWith("event: change")).map((c) => (JSON.parse(c.split("data: ")[1]!) as { topics: string[] }).topics);
      const admin = writes({ kind: "full" }, 1);
      const mai = writes({ kind: "granted", tools: [{ tool: "worklog-assistant", projects: null }] }, 2);
      const an = writes({ kind: "granted", tools: [{ tool: "worklog-assistant", projects: null }] }, 3);
      const khach = writes({ kind: "granted", tools: [{ tool: "translator", projects: null }] }, 4);
      hub.signal(["worklog-assistant.reminder"]);
      vi.advanceTimersByTime(300);
      expect([admin, mai, an, khach].map(topicsOf)).toEqual([[["worklog-assistant.reminder"]], [["worklog-assistant.reminder"]], [["worklog-assistant.reminder"]], []]);
      hub.signal(["worklog-assistant.reminder"], { userId: 2 });
      vi.advanceTimersByTime(300);
      expect([admin, mai, an, khach].map((w) => topicsOf(w).length)).toEqual([1, 2, 1, 0]);
      hub.closeAll();
    } finally {
      vi.useRealTimers();
    }
  });

  it("người nhận theo D-2: admin đủ, member có translator chỉ issues + projects, member không tool không nhận", () => {
    vi.useFakeTimers();
    try {
      const deps = buildDeps("fake");
      const hub = deps.pushHub;
      const writes = (access: import("./contexts/identity-access/domain/tool-access.ts").UserAccess, userId: number) => {
        const out: string[] = [];
        hub.open({ userId, username: `u${userId}`, role: access.kind === "full" ? "admin" : "member", access, sessionTokenHash: `h${userId}` }, { write: (c) => void out.push(c), close: () => {} });
        return out;
      };
      const admin = writes({ kind: "full" }, 1);
      const member = writes({ kind: "granted", tools: [{ tool: "translator", projects: null }] }, 2);
      const none = writes({ kind: "granted", tools: [] }, 3);
      hub.signal([...hub.topicsOf("translator"), ...hub.topicsOf("admin"), "app.session"]);
      vi.advanceTimersByTime(300);
      const topicsOf = (w: string[]) => w.filter((c) => c.startsWith("event: change")).map((c) => (JSON.parse(c.split("data: ")[1]!) as { topics: string[] }).topics);
      expect(topicsOf(admin)).toEqual([["translator.issues", "translator.projects", "translator.unread", "translator.queue", "translator.status", "admin.members", "admin.invites", "admin.aiSettings"]]);
      expect(topicsOf(member)).toEqual([["translator.issues", "translator.projects"]]);
      expect(topicsOf(none)).toEqual([]);
      hub.closeAll();
    } finally {
      vi.useRealTimers();
    }
  });

  it("kiểm môi trường xong (nhánh thật) phát translator.status", async () => {
    const { buildDeps: build } = await import("./composition-root.ts");
    writeFileSync(path.join(dir, "config.json"), JSON.stringify({ project: { owner: "fake", number: 1 }, pollIntervalMin: 7, claudeCliConfig: path.join(dir, "no-such.json") }));
    const started = startup({ env: { GH_HOST: "ghes.example.test", APP_DATA_DIR: dir }, platform: process.platform, homedir: "/unused", acquireLock: noLock });
    if (!started.ok) throw new Error(started.lines.join("\n"));
    const deps = build("real", { config: started.config, storage: started.storage, dataDir: started.dataDir, log: () => {}, schedule: () => () => {} });
    const spy = vi.spyOn(deps.pushHub, "signal");
    await deps.checkEnvironment();
    expect(spy).toHaveBeenCalledWith(["translator.status"]);
    started.storage.close();
  });
});

describe("067 nhánh thật: Kho bí mật AI với dataDir tạm", () => {
  it("in dòng STATE lúc dựng; lưu key tạo <dataDir>/secrets/ai-master.key đúng chỗ, không ở app.db; thiếu dataDir và masterKeys thì ném", () => {
    writeFileSync(path.join(dir, "config.json"), JSON.stringify({ project: { owner: "fake", number: 1 }, pollIntervalMin: 7, claudeCliConfig: path.join(dir, "no-such.json") }));
    const started = startup({ env: { GH_HOST: "ghes.example.test", APP_DATA_DIR: dir }, platform: process.platform, homedir: "/unused", acquireLock: noLock });
    if (!started.ok) throw new Error(started.lines.join("\n"));
    const lines: string[] = [];
    const deps = buildDeps("real", { config: started.config, storage: started.storage, dataDir: started.dataDir, log: (l) => void lines.push(l), schedule: () => () => {} });
    expect(lines.filter((l) => l.startsWith("[ai-secrets]"))).toEqual(["[ai-secrets] STATE baseUrl=not_set appKey=not_set"]);
    const keyFile = path.join(started.dataDir, "secrets", "ai-master.key");
    expect(readdirSync(started.dataDir)).not.toContain("secrets");

    expect(deps.aiSettings.saveBaseUrl.save("https://litellm.corp-test.local", 1)).toEqual({ ok: true });
    expect(deps.aiSettings.saveAppKey.save({ token: "sk-test-0123456789abcdefWXYZ", model: "m" }, 1)).toEqual({ ok: true });
    expect(readFileSync(keyFile, "utf8")).toMatch(/^bt-master-v1:[A-Za-z0-9+/]{43}=\n$/);
    expect(readdirSync(path.join(started.dataDir, "secrets"))).toEqual(["ai-master.key"]);
    expect(deps.aiCredentials.resolve("app")).toMatchObject({ ok: true, credential: { baseUrl: "https://litellm.corp-test.local", model: "m" } });
    expect(lines.filter((l) => l.startsWith("[ai-secrets] MASTER_KEY_CREATED"))).toHaveLength(1);
    expect(readFileSync(path.join(started.dataDir, "app.db")).includes(Buffer.from("litellm.corp-test.local"))).toBe(false);
    started.storage.close();

    // Dựng lại (như khởi động lại app): file khoá còn, STATE = set/set.
    const again = startup({ env: { GH_HOST: "ghes.example.test", APP_DATA_DIR: dir }, platform: process.platform, homedir: "/unused", acquireLock: noLock });
    if (!again.ok) throw new Error(again.lines.join("\n"));
    const lines2: string[] = [];
    buildDeps("real", { config: again.config, storage: again.storage, dataDir: again.dataDir, log: (l) => void lines2.push(l), schedule: () => () => {} });
    expect(lines2.filter((l) => l.startsWith("[ai-secrets]"))).toEqual(["[ai-secrets] STATE baseUrl=set appKey=set"]);
    expect(lines2.join("\n")).not.toMatch(/WXYZ|litellm|master/);
    expect(() => buildDeps("real", { config: again.config, storage: again.storage, log: () => {} })).toThrow(/dataDir/);
    again.storage.close();
  });
});
