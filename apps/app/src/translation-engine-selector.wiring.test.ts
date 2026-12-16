import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AnthropicApiProvider, type AnthropicApiProviderOptions } from "@app/ai-core/anthropic-api";
import { buildDeps, type Deps } from "./composition-root.ts";
import { startup } from "./startup.ts";
import { setupFakeGh } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/testing/fake-gh-setup.ts";
import type { GitHubFixture } from "./tools/translator/test-harness/github-fixture.ts";
import { fakeMessagesFetch } from "./tools/translator/test-harness/fake-messages-fetch.ts";
import { MASTER_KEY_FILE_NAME } from "./shared/infrastructure/secrets/file-master-key-store.ts";

// 071 AC-12: composition root nhánh thật chọn engine cho MỖI lần chạy job (không dựng lại deps). Không mạng, không AI thật:
// fake-claude-cli.mjs (đếm lần spawn qua --fake-record) và fetch giả cho AnthropicApiProvider.

const FAKE_CLI = fileURLToPath(new URL("../../../packages/ai-core/src/infrastructure/claude-cli/testing/fake-claude-cli.mjs", import.meta.url));
const CRED = { token: "sk-test-0123456789abcdefWXYZ", baseUrl: "https://litellm.corp-test.local/gw", model: "team-default" };
const noLock = () => ({ ok: true as const, release: () => {} });

let dir: string;
const prev = process.env["APP_DATA_DIR"];
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "ghit-071-"));
  process.env["APP_DATA_DIR"] = dir;
});
afterEach(() => {
  if (prev === undefined) delete process.env["APP_DATA_DIR"];
  else process.env["APP_DATA_DIR"] = prev;
  rmSync(dir, { recursive: true, force: true });
});

const iss = (n: number, body = `本文${n}`, title = `題名${n}`) => ({
  nodeId: `I_${n}`, repo: "o/r", number: n, url: `https://x/I_${n}`, title, body, assignees: [], updatedAt: `2026-12-0${n}T00:00:00Z`, comments: [],
});

function boot(opts: { cli?: "ok" | "missing" } = {}) {
  const cliPath = path.join(dir, "cli.json");
  const record = path.join(dir, "cli-record.jsonl");
  if (opts.cli !== "missing") {
    writeFileSync(cliPath, JSON.stringify({ command: process.execPath, args: [FAKE_CLI, "--fake-record", record], timeoutSeconds: 45, maxInputChars: 1000 }));
  }
  writeFileSync(path.join(dir, "config.json"), JSON.stringify({ project: { owner: "o", number: 1 }, pollIntervalMin: 5, claudeCliConfig: cliPath }));
  const started = startup({ env: { GH_HOST: "ghes.example.test", APP_DATA_DIR: dir }, platform: process.platform, homedir: "/unused", acquireLock: noLock });
  if (!started.ok) throw new Error(started.lines.join("\n"));
  const issues: Array<ReturnType<typeof iss>> = [];
  const fixture = (): GitHubFixture => ({
    project: { owner: "o", ownerType: "org", number: 1, title: "P" },
    statusField: { name: "Status", kind: "single_select", options: [{ name: "Done", optionId: "o1" }] },
    items: issues.map((issue) => ({ kind: "issue" as const, issue })),
  });
  const fake = setupFakeGh(fixture(), "ok", {}, { GH_HOST: "ghes.example.test" });
  const fixturePath = fake.config.env!["FAKE_GH_FIXTURE"]!;
  const api = fakeMessagesFetch();
  const providerOptions: AnthropicApiProviderOptions[] = [];
  const lines: string[] = [];
  const deps: Deps = buildDeps("real", {
    config: started.config,
    storage: started.storage,
    dataDir: started.dataDir,
    log: (l) => void lines.push(l),
    gh: fake.config,
    schedule: () => () => {},
    translationSchedule: () => () => {},
    port: 4317,
    ghHost: "ghes.example.test",
    createApiProvider: (o) => {
      providerOptions.push(o);
      return new AnthropicApiProvider({ ...o, fetch: api.fetch });
    },
  });
  return {
    deps,
    lines,
    api,
    providerOptions,
    cliSpawns: () => (existsSync(record) ? readFileSync(record, "utf8").trim().split("\n").filter(Boolean).length : 0),
    /** Thêm issue vào board, poll (issue mới → job) rồi chạy hàng đợi tới hết. */
    async translateIssue(issue: ReturnType<typeof iss>) {
      issues.push(issue);
      writeFileSync(fixturePath, JSON.stringify(fixture()));
      await deps.pollCycle!.run();
      return deps.translationWorker!.drain();
    },
    async baseline() {
      await deps.pollCycle!.run();
    },
    seedCredential() {
      expect(deps.aiSettings.saveBaseUrl.save(CRED.baseUrl, 1)).toEqual({ ok: true });
      expect(deps.aiSettings.saveAppKey.save({ token: CRED.token, model: CRED.model, authHeader: "x-api-key" }, 1)).toEqual({ ok: true });
    },
    jobs: () => deps.storage.raw.prepare("SELECT status, attempts, last_error FROM job").all(),
    /** (121) Ghi lại config.json với khối `translator` tuỳ ý (đọc lại mỗi job). */
    setTranslator(translator: unknown) {
      writeFileSync(path.join(dir, "config.json"), JSON.stringify({ project: { owner: "o", number: 1 }, pollIntervalMin: 5, claudeCliConfig: cliPath, ...(translator === undefined ? {} : { translator }) }));
    },
    close: () => deps.storage.close(),
  };
}

const translateLines = (lines: string[]) => lines.filter((l) => l.startsWith("[translate] "));

describe("071 AC-12 composition root nhánh thật chọn engine cho mỗi lần chạy job", () => {
  it("claude-cli → spawn fake CLI, fetch 0; anthropic-api → POST <baseUrl>/v1/messages theo CRED, CLI không spawn; đổi model có hiệu lực ngay; mất khoá chủ → not_configured, job chờ", async () => {
    const a = boot();
    a.seedCredential();
    await a.baseline();

    // provider claude-cli (mặc định)
    expect((await a.translateIssue(iss(1))).ok).toBe(1);
    expect(a.cliSpawns()).toBe(1);
    expect(a.api.sent).toHaveLength(0);
    expect(translateLines(a.lines).at(-1)).toMatch(/^\[translate\] OK .* provider=claude-cli requester=- key=cli$/);

    // chọn anthropic-api, không dựng lại deps
    expect(a.deps.aiSettings.selectProvider.select("anthropic-api", 1).ok).toBe(true);
    expect((await a.translateIssue(iss(2, "あ".repeat(600), "い".repeat(600)))).ok).toBe(1);
    expect(a.cliSpawns()).toBe(1);
    expect(a.api.sent.length).toBe(2); // title + body > maxInputChars 1000 của cấu hình CLI → hai lô
    for (const s of a.api.sent) {
      expect(s.url).toBe(`${CRED.baseUrl}/v1/messages`);
      expect(s.method).toBe("POST");
      expect(s.body.model).toBe(CRED.model);
      expect(s.headers.get("x-api-key")).toBe(CRED.token);
      expect(s.headers.get("authorization")).toBeNull();
      expect(s.body.max_tokens).toBe(32_768); // 121: mặc định khối translator, không còn 16 384
    }
    expect(a.providerOptions.at(-1)).toMatchObject({ defaultTimeoutMs: 900_000, maxOutputTokens: 32_768 }); // 121: hạn không còn lấy timeoutSeconds (45) của cấu hình CLI;
    expect(translateLines(a.lines).at(-1)).toMatch(/^\[translate\] OK .* provider=anthropic-api requester=- key=app$/);
    expect(a.deps.storage.raw.prepare("SELECT DISTINCT model FROM content_translation WHERE issue_id = 'I_2'").all()).toEqual([{ model: "corp/fast-reported" }]);

    // thay model của key (giữ token) → request kế tiếp mang model mới, không restart
    expect(a.deps.aiSettings.saveAppKey.save({ model: "team-other" }, 1)).toEqual({ ok: true });
    const before = a.api.sent.length;
    expect((await a.translateIssue(iss(3))).ok).toBe(1);
    expect(a.api.sent.slice(before).map((s) => s.body.model)).toEqual(["team-other"]);
    expect(a.cliSpawns()).toBe(1);

    // khoá chủ mất → not_configured (detail lý do credential), không gọi engine nào, job chờ, attempts không tăng
    rmSync(path.join(dir, "secrets", MASTER_KEY_FILE_NAME));
    const sentBefore = a.api.sent.length;
    const report = await a.translateIssue(iss(4));
    expect(report).toMatchObject({ ok: 0, failed: 0, retried: 1 });
    expect(a.api.sent.length).toBe(sentBefore);
    expect(a.cliSpawns()).toBe(1);
    expect(a.jobs()).toEqual([{ status: "queued", attempts: 0, last_error: "not_configured" }]);
    expect(translateLines(a.lines).at(-1)).toMatch(/^\[translate\] WAIT job=\d+ reason=not_configured next=1800s provider=anthropic-api requester=- key=app$/);
    const req = { direction: { from: "ja", to: "vi" }, segments: [{ id: "a", text: "ログイン" }], context: { glossary: [] } } as const;
    const selected = a.deps.translationEngines.select(null);
    expect(selected.provider).toBe("anthropic-api");
    await expect(selected.translator.translate(req)).rejects.toMatchObject({ reason: "not_configured", detail: expect.stringMatching(/^(key|base_url)_needs_reentry$/) });

    // không lộ bí mật trong log
    const all = a.lines.join("\n");
    for (const s of [CRED.token, "0123456789abcdef", CRED.baseUrl, "litellm.corp-test.local", "team-other", "題名", "本文"]) expect(all).not.toContain(s);
    a.close();
  });

  it("116 AC-17: luật key theo người yêu cầu — key riêng (token + model của member), chưa có key riêng → key app, tắt key chung → not_configured, không gọi gateway", async () => {
    const a = boot();
    a.seedCredential();
    expect(a.deps.aiSettings.selectProvider.select("anthropic-api", 1).ok).toBe(true);
    const MEMBER_TOKEN = "sk-mem-0123456789abcdefMEMB";
    expect(a.deps.accountAiKey.saveKey.save(7, { token: MEMBER_TOKEN, model: "m1" })).toEqual({ ok: true });
    const req = (text: string) => ({ direction: { from: "ja", to: "vi" }, segments: [{ id: "a", text }], context: { glossary: [] } }) as const;

    const own = a.deps.translationEngines.select({ userId: 7, keyRule: "requester" });
    expect(own).toMatchObject({ provider: "anthropic-api", keySource: "user" });
    await own.translator.translate(req("ログイン"));
    expect(a.api.sent.at(-1)!.body.model).toBe("m1");
    expect(a.api.sent.at(-1)!.headers.get("authorization")).toBe(`Bearer ${MEMBER_TOKEN}`);

    const shared = a.deps.translationEngines.select({ userId: 8, keyRule: "requester" });
    expect(shared.keySource).toBe("app");
    await shared.translator.translate(req("設定"));
    expect(a.api.sent.at(-1)!.body.model).toBe(CRED.model);
    expect(a.api.sent.at(-1)!.headers.get("x-api-key")).toBe(CRED.token);

    expect(a.deps.aiSettings.setSharedKeyScope.set("member-translate", false, 1).ok).toBe(true);
    const off = a.deps.translationEngines.select({ userId: 8, keyRule: "requester" });
    expect(off.keySource).toBeNull();
    const sent = a.api.sent.length;
    await expect(off.translator.translate(req("保存"))).rejects.toMatchObject({ reason: "not_configured", detail: "shared_key_off" });
    expect(a.api.sent.length).toBe(sent);
    expect(a.deps.translationEngines.select({ userId: 1, keyRule: "app" }).keySource).toBe("app");
    expect(a.cliSpawns()).toBe(0);
    a.close();
  });

  it("anthropic-api mà cấu hình CLI hỏng → not_configured như CLI, không gọi fetch", async () => {
    const a = boot({ cli: "missing" });
    a.seedCredential();
    expect(a.deps.aiSettings.selectProvider.select("anthropic-api", 1).ok).toBe(true);
    const req = { direction: { from: "ja", to: "vi" }, segments: [{ id: "a", text: "ログイン" }], context: { glossary: [] } } as const;
    await expect(a.deps.translationEngines.select(null).translator.translate(req)).rejects.toMatchObject({ reason: "not_configured" });
    expect(a.api.sent).toHaveLength(0);
    a.close();
  });

  it("AC-14: setting ai.provider lạ (agent-sdk) hoặc vắng → bộ chọn trả claude-cli, kể cả khi credential API dùng được", async () => {
    const a = boot();
    a.seedCredential();
    expect(a.deps.translationEngines.select(null).provider).toBe("claude-cli"); // vắng
    a.deps.settings.set("ai.provider", "agent-sdk");
    const selected = a.deps.translationEngines.select(null);
    expect(selected.provider).toBe("claude-cli");
    const req = { direction: { from: "ja", to: "vi" }, segments: [{ id: "a", text: "ログイン" }], context: { glossary: [] } } as const;
    await selected.translator.translate(req);
    expect(a.cliSpawns()).toBe(1);
    expect(a.api.sent).toHaveLength(0);
    a.close();
  });

  it("cache tách theo provider + model; quay về claude-cli trúng cache CLI cũ (không spawn)", async () => {
    const a = boot();
    a.seedCredential();
    const req = { direction: { from: "ja", to: "vi" }, segments: [{ id: "a", text: "ログイン画面" }], context: { glossary: [] } } as const;
    const run = () => a.deps.translationEngines.select(null).translator.translate(req);
    expect((await run()).model).not.toBeNull(); // CLI gọi engine
    expect(a.cliSpawns()).toBe(1);
    a.deps.aiSettings.selectProvider.select("anthropic-api", 1);
    expect((await run()).model).toBe("corp/fast-reported"); // không trúng cache CLI
    expect((await run()).model).toBeNull(); // trúng cache API cùng model
    a.deps.aiSettings.saveAppKey.save({ model: "team-other" }, 1);
    expect((await run()).model).toBe("corp/fast-reported"); // model khác → trượt cache
    expect(a.api.sent).toHaveLength(2);
    a.deps.aiSettings.selectProvider.select("claude-cli", 1);
    expect((await run()).model).toBeNull(); // trúng cache CLI cũ
    expect(a.cliSpawns()).toBe(1);
    a.close();
  });
});

describe("121 AC-1..AC-4 khối translator trong config.json", () => {
  const req = { direction: { from: "ja", to: "vi" }, segments: [{ id: "a", text: "ログイン" }], context: { glossary: [] } } as const;

  it("AC-2: đặt trần và hạn, sửa file không cần restart có hiệu lực ở lần dịch kế tiếp", async () => {
    const a = boot();
    a.seedCredential();
    a.deps.aiSettings.selectProvider.select("anthropic-api", 1);
    a.setTranslator({ maxOutputTokens: 40_000, timeoutSeconds: 1200 });
    await a.deps.translationEngines.select(null).translator.translate(req);
    expect(a.providerOptions.at(-1)).toMatchObject({ defaultTimeoutMs: 1_200_000, maxOutputTokens: 40_000 });
    expect(a.api.sent.at(-1)?.body.max_tokens).toBe(40_000);
    a.setTranslator({ maxOutputTokens: 50_000 });
    await a.deps.translationEngines.select(null).translator.translate({ ...req, segments: [{ id: "a", text: "別の文章" }] });
    expect(a.api.sent.at(-1)?.body.max_tokens).toBe(50_000);
    expect(a.providerOptions.at(-1)).toMatchObject({ defaultTimeoutMs: 900_000 });
    a.close();
  });

  it("AC-3: khối sai lúc chạy → not_configured, không gọi gateway, thông báo chỉ nêu tên khoá; job chờ", async () => {
    const a = boot();
    a.seedCredential();
    await a.baseline();
    a.deps.aiSettings.selectProvider.select("anthropic-api", 1);
    for (const [bad, field] of [[{ maxOutputTokens: 500 }, "translator.maxOutputTokens"], [{ timeoutSeconds: 99999 }, "translator.timeoutSeconds"], ["x", "translator"]] as const) {
      a.setTranslator(bad);
      const e = await a.deps.translationEngines.select(null).translator.translate(req).then(() => null, (x: unknown) => x as Error & { reason: string; field?: string });
      expect(e).toMatchObject({ reason: "not_configured", field });
      expect(e?.message).toContain(field);
      expect(e?.message).not.toContain("99999");
      expect(e?.message).not.toContain("500");
    }
    expect(a.api.sent).toHaveLength(0);
    a.setTranslator({ maxOutputTokens: 500 });
    const report = await a.translateIssue(iss(1));
    expect(report).toMatchObject({ ok: 0, failed: 0, retried: 1 });
    expect(a.jobs()).toEqual([{ status: "queued", attempts: 0, last_error: "not_configured" }]);
    expect(translateLines(a.lines).at(-1)).toMatch(/^\[translate\] WAIT job=\d+ reason=not_configured next=1800s provider=anthropic-api requester=- key=app$/);
    expect(a.api.sent).toHaveLength(0);
    a.close();
  });

  it("AC-4: provider claude-cli vẫn dùng timeoutSeconds của cấu hình CLI, khối translator không ảnh hưởng", async () => {
    const a = boot();
    a.setTranslator({ maxOutputTokens: 40_000 });
    await a.deps.translationEngines.select(null).translator.translate(req);
    expect(a.cliSpawns()).toBe(1);
    expect(a.providerOptions).toHaveLength(0);
    expect(a.api.sent).toHaveLength(0);
    a.close();
  });
});
