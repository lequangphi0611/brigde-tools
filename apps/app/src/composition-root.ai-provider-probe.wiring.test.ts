import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FetchLike } from "@app/ai-core/anthropic-api";
import { aiApiCheckOf, buildAiProviderProbe, buildDeps, type Deps } from "./composition-root.ts";
import { startup } from "./startup.ts";
import { CheckAiConnection, type AiConnectionCheck } from "./contexts/ai-secrets/application/check-ai-connection.ts";
import { AiProviderSetting } from "./contexts/ai-secrets/application/ai-provider-setting.ts";
import { ResolveAiCredential, SaveAiBaseUrl, SaveAppAiKey, type AiSecretsDeps } from "./contexts/ai-secrets/application/ai-secrets.ts";
import { AesGcmSecretCipher } from "./shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { FakeAiGateway } from "./contexts/ai-secrets/infrastructure/fake-ai-gateway.ts";
import { InMemoryMasterKeyStore } from "./shared/infrastructure/secrets/in-memory-master-key-store.ts";
import { SqliteAiSecretRepository } from "./contexts/ai-secrets/infrastructure/sqlite-ai-secret-repository.ts";
import { openAppStorage } from "./shared/infrastructure/sqlite/app-storage.ts";
import { SqliteSettingStore } from "./shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { ControllableClock } from "./shared/testing/controllable-clock.ts";
import { setupFakeGh } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/testing/fake-gh-setup.ts";
import type { AiApiCheck, AiProviderCheck } from "./tools/translator/contexts/operations/domain/environment-report.ts";

// 072 AC-13: adapter `AiProviderProbe` ở composition root (nhánh fake và nhánh thật với `fetch` giả). Không mạng, không AI thật.

const TOKEN = "sk-test-0123456789abcdefWXYZ";
const URL_ = "https://litellm.corp-test.local";
const MODEL = "corp/Fast-Alias@2";
const SECRET = /sk-test|0123456789abcdef|WXYZ|litellm|corp-test|corp\/Fast|Fast-Alias/;

describe("072 aiApiCheckOf: mọi AiConnectionCheck → AiApiCheck chỉ mang mã", () => {
  it.each<[AiConnectionCheck, AiApiCheck]>([
    [{ result: "ok", source: "saved", models: [MODEL, "other"], truncated: false, modelListed: true }, { status: "ok", modelListed: true }],
    [{ result: "ok", source: "saved", models: ["other"], truncated: true, modelListed: false }, { status: "ok", modelListed: false }],
    [{ result: "ok", source: "saved", models: [MODEL], truncated: false }, { status: "ok", modelListed: true }],
    [{ result: "base_url_not_set" }, { status: "not_configured", reason: "base_url_not_set" }],
    [{ result: "base_url_needs_reentry" }, { status: "not_configured", reason: "base_url_needs_reentry" }],
    [{ result: "key_not_set" }, { status: "not_configured", reason: "key_not_set" }],
    [{ result: "key_needs_reentry" }, { status: "not_configured", reason: "key_needs_reentry" }],
    [{ result: "key_rejected", status: 401 }, { status: "fail", result: "key_rejected", httpStatus: 401 }],
    [{ result: "access_denied", status: 403 }, { status: "fail", result: "access_denied", httpStatus: 403 }],
    [{ result: "not_found", status: 405 }, { status: "fail", result: "not_found", httpStatus: 405 }],
    [{ result: "rate_limited", status: 429 }, { status: "fail", result: "rate_limited", httpStatus: 429 }],
    [{ result: "gateway_error", status: 503 }, { status: "fail", result: "gateway_error", httpStatus: 503 }],
    [{ result: "bad_response" }, { status: "fail", result: "bad_response" }],
    [{ result: "unreachable", reason: "tls_untrusted" }, { status: "fail", result: "unreachable", network: "tls_untrusted" }],
  ])("%j → %j", (check, expected) => {
    const api = aiApiCheckOf(check);
    expect(api).toEqual(expected);
    expect(JSON.stringify(api)).not.toMatch(SECRET);
  });
});

describe("072 buildAiProviderProbe (CheckAiConnection thật trên FakeAiGateway)", () => {
  function setup() {
    const db = openAppStorage({ path: ":memory:" });
    const settings = new SqliteSettingStore(db);
    const clock = new ControllableClock();
    const lines: string[] = [];
    const masterKeys = new InMemoryMasterKeyStore();
    const deps: AiSecretsDeps = { repository: new SqliteAiSecretRepository(db), cipher: new AesGcmSecretCipher(masterKeys), clock, log: (l) => void lines.push(l) };
    const gateway = new FakeAiGateway();
    const provider = new AiProviderSetting(settings);
    const checkConnection = new CheckAiConnection({ ...deps, credentials: new ResolveAiCredential(deps), gateway, monotonicMs: () => 0 });
    const probe = buildAiProviderProbe({ provider, checkConnection });
    const seed = () => {
      expect(new SaveAiBaseUrl(deps).save(URL_, 1)).toEqual({ ok: true });
      expect(new SaveAppAiKey(deps).save({ token: TOKEN, model: MODEL }, 1)).toEqual({ ok: true });
      lines.length = 0;
    };
    return { probe, provider, gateway, lines, masterKeys, seed };
  }

  it("claude-cli → không gọi gateway, không dòng CHECK, trả { provider: claude-cli }", async () => {
    const s = setup();
    s.seed();
    expect(s.probe.selected()).toBe("claude-cli");
    expect(await s.probe.check()).toEqual({ provider: "claude-cli" });
    expect(s.gateway.stats().calls).toBe(0);
    expect(s.lines).toEqual([]);
  });

  it("anthropic-api → CheckAiConnection(saved) bằng base URL + key đã lưu; một dòng CHECK by=system mỗi lần; cause khi unreachable", async () => {
    const s = setup();
    s.seed();
    s.provider.write("anthropic-api");
    expect(s.probe.selected()).toBe("anthropic-api");
    s.gateway.setScript({ models: [MODEL, "other"], acceptToken: TOKEN });
    expect(await s.probe.check()).toEqual({ provider: "anthropic-api", api: { status: "ok", modelListed: true } });
    expect(s.gateway.lastBaseUrl()).toBe(URL_);
    expect(s.lines).toEqual(["[ai-secrets] CHECK by=system source=saved result=ok models=2 listed=yes ms=0 key=app"]);

    const cases: Array<[Parameters<FakeAiGateway["setScript"]>[0], AiProviderCheck, string]> = [
      [{ models: ["other"] }, { provider: "anthropic-api", api: { status: "ok", modelListed: false } }, "result=ok models=1 listed=no ms=0"],
      [{ status: 401 }, { provider: "anthropic-api", api: { status: "fail", result: "key_rejected", httpStatus: 401 } }, "result=key_rejected status=401 models=0 listed=- ms=0"],
      [{ badResponse: true }, { provider: "anthropic-api", api: { status: "fail", result: "bad_response" } }, "result=bad_response models=0 listed=- ms=0"],
      [{ unreachable: "tls_untrusted" }, { provider: "anthropic-api", api: { status: "fail", result: "unreachable", network: "tls_untrusted" } }, "result=unreachable reason=tls_untrusted models=0 listed=- ms=0 cause=none"],
    ];
    for (const [script, expected, tail] of cases) {
      s.gateway.setScript(script);
      s.lines.length = 0;
      const r = await s.probe.check();
      expect(r).toEqual(expected);
      expect(JSON.stringify(r)).not.toMatch(SECRET);
      expect(s.lines).toEqual([`[ai-secrets] CHECK by=system source=saved ${tail} key=app`]);
    }
  });

  it("anthropic-api mà khoá chủ mất → not_configured base_url_needs_reentry, không gọi gateway", async () => {
    const s = setup();
    s.seed();
    s.provider.write("anthropic-api");
    s.masterKeys.lose();
    const calls = s.gateway.stats().calls;
    expect(await s.probe.check()).toEqual({ provider: "anthropic-api", api: { status: "not_configured", reason: "base_url_needs_reentry" } });
    expect(s.gateway.stats().calls).toBe(calls);
    expect(s.lines).toEqual(["[ai-secrets] CHECK by=system source=saved result=base_url_needs_reentry models=0 listed=- ms=0 key=app"]);
  });
});

describe("072 nhánh fake: EnvironmentChecks dùng adapter trên FakeAiGateway; /api/status theo provider", () => {
  async function setGateway(deps: Deps, body: unknown) {
    const res = await deps.harness!.aiSecrets.routes.request("/gateway", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    expect(res.status).toBe(200);
  }
  const calls = async (deps: Deps) => ((await (await deps.harness!.aiSecrets.routes.request("/gateway")).json()) as { calls: number }).calls;

  it("claude-cli: gateway 0 lần; anthropic-api: gateway 1 lần mỗi lần kiểm, aiApi/aiCheckedProvider/problems theo kết quả", async () => {
    const deps = buildDeps("fake");
    expect(deps.aiSettings.saveBaseUrl.save(URL_, 1)).toEqual({ ok: true });
    expect(deps.aiSettings.saveAppKey.save({ token: TOKEN, model: MODEL }, 1)).toEqual({ ok: true });
    await setGateway(deps, { models: [MODEL] });

    const cli = await deps.checkEnvironment!({ shouldLog: () => true });
    expect(cli.ai).toEqual({ provider: "claude-cli" });
    expect(await calls(deps)).toBe(0);
    expect(deps.queries.status.get().environment).toMatchObject({ aiProvider: "claude-cli", aiApi: null, aiCheckedProvider: "claude-cli" });

    expect(deps.aiSettings.selectProvider.select("anthropic-api", 1).ok).toBe(true);
    // đổi provider không tự kiểm: trang theo provider hiện tại, kết quả cũ là của claude-cli
    expect(deps.queries.status.get().environment).toMatchObject({ aiProvider: "anthropic-api", aiApi: null, aiCheckedProvider: "claude-cli" });
    expect(await calls(deps)).toBe(0);

    await deps.checkEnvironment!({ shouldLog: () => true });
    expect(await calls(deps)).toBe(1);
    expect(deps.queries.status.get().environment).toMatchObject({ aiProvider: "anthropic-api", aiApi: { status: "ok", modelListed: true }, aiCheckedProvider: "anthropic-api" });
    expect(deps.queries.status.summary()).toEqual({ problems: [] });

    await setGateway(deps, { status: 401 });
    await deps.checkEnvironment!({ shouldLog: () => true });
    expect(await calls(deps)).toBe(2);
    const view = deps.queries.status.get();
    expect(view.environment.aiApi).toEqual({ status: "fail", result: "key_rejected", httpStatus: 401 });
    expect(view.problems).toContain("ai_api");
    expect(deps.queries.status.summary().problems).toContain("ai_api");
    expect(JSON.stringify([view, deps.queries.status.summary()])).not.toMatch(SECRET);
    deps.storage.close();
  });
});

describe("072 AC-13 nhánh thật: kiểm lúc khởi động có API in [check] … provider=anthropic-api api=… (fetch giả)", () => {
  let dir: string;
  const prev = process.env["APP_DATA_DIR"];
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "ghit-072-"));
    process.env["APP_DATA_DIR"] = dir;
  });
  afterEach(() => {
    if (prev === undefined) delete process.env["APP_DATA_DIR"];
    else process.env["APP_DATA_DIR"] = prev;
    rmSync(dir, { recursive: true, force: true });
  });

  function boot() {
    writeFileSync(path.join(dir, "config.json"), JSON.stringify({ project: { owner: "o", number: 1 }, pollIntervalMin: 5, claudeCliConfig: path.join(dir, "missing-cli.json") }));
    const started = startup({ env: { GH_HOST: "ghes.example.test", APP_DATA_DIR: dir }, platform: process.platform, homedir: "/unused", acquireLock: () => ({ ok: true as const, release: () => {} }) });
    if (!started.ok) throw new Error(started.lines.join("\n"));
    const fake = setupFakeGh({ project: { owner: "o", ownerType: "org", number: 1, title: "P" }, statusField: { name: "Status", kind: "single_select", options: [] }, items: [] }, "ok", {}, { GH_HOST: "ghes.example.test" });
    const sent: { url: string; method: string }[] = [];
    let respond: () => Response = () => new Response(JSON.stringify({ object: "list", data: [{ id: MODEL }, { id: "other" }] }), { status: 200, headers: { "content-type": "application/json" } });
    const fetch: FetchLike = async (input, init) => {
      sent.push({ url: String(input), method: init?.method ?? "GET" });
      return respond();
    };
    const lines: string[] = [];
    const deps = buildDeps("real", {
      config: started.config,
      storage: started.storage,
      dataDir: started.dataDir,
      log: (l) => void lines.push(l),
      gh: fake.config,
      schedule: () => () => {},
      translationSchedule: () => () => {},
      port: 4317,
      ghHost: "ghes.example.test",
      aiGatewayFetch: fetch,
    });
    return {
      deps,
      lines,
      sent,
      setRespond: (r: () => Response) => void (respond = r),
      check: async () => {
        lines.length = 0;
        return deps.checkEnvironment!({ shouldLog: () => true });
      },
    };
  }

  it("claude-cli: không fetch, không CHECK; anthropic-api: một GET <URL>/v1/models, một CHECK by=system, [check] … api=OK; lỗi mạng có cause", async () => {
    const a = boot();
    try {
      expect(a.deps.aiSettings.saveBaseUrl.save(URL_, 1)).toEqual({ ok: true });
      expect(a.deps.aiSettings.saveAppKey.save({ token: TOKEN, model: MODEL }, 1)).toEqual({ ok: true });

      await a.check();
      expect(a.sent).toHaveLength(0);
      expect(a.lines.filter((l) => l.startsWith("[ai-secrets] CHECK"))).toEqual([]);
      expect(a.lines.filter((l) => l.startsWith("[check] "))).toEqual(["[check] gh=OK claude=FAIL:config_missing provider=claude-cli"]);

      expect(a.deps.aiSettings.selectProvider.select("anthropic-api", 1).ok).toBe(true);
      await a.check();
      expect(a.sent).toEqual([{ url: `${URL_}/v1/models`, method: "GET" }]);
      expect(a.lines.filter((l) => l.startsWith("[ai-secrets] CHECK"))).toEqual([expect.stringMatching(/^\[ai-secrets\] CHECK by=system source=saved result=ok models=2 listed=yes ms=\d+ key=app$/)]);
      expect(a.lines.filter((l) => l.startsWith("[check] "))).toEqual(["[check] gh=OK claude=FAIL:config_missing provider=anthropic-api api=OK"]);

      a.setRespond(() => {
        throw new TypeError("fetch failed litellm.corp-test.local", { cause: Object.assign(new Error("getaddrinfo ENOTFOUND litellm.corp-test.local"), { code: "ENOTFOUND" }) });
      });
      await a.check();
      expect(a.sent).toHaveLength(2);
      expect(a.lines.filter((l) => l.startsWith("[ai-secrets] CHECK"))).toEqual([expect.stringMatching(/^\[ai-secrets\] CHECK by=system source=saved result=unreachable reason=dns models=0 listed=- ms=\d+ cause=ENOTFOUND key=app$/)]);
      expect(a.lines.filter((l) => l.startsWith("[check] "))).toEqual(["[check] gh=OK claude=FAIL:config_missing provider=anthropic-api api=FAIL:unreachable:dns"]);

      // AC-9: /api/status và summary không lộ token, URL, host, model, dấu vân, cause
      const json = JSON.stringify([a.deps.queries.status.get(), a.deps.queries.status.summary()]);
      expect(json).not.toMatch(SECRET);
      expect(json).not.toContain("ENOTFOUND");
      expect(a.deps.queries.status.summary().problems).toContain("ai_api");
      // cả log cũng không lộ bí mật
      expect(a.lines.join("\n")).not.toMatch(SECRET);
    } finally {
      a.deps.storage.close();
    }
  });
});
