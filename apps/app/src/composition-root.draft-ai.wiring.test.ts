import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AiCallFailure, FakeAiProvider, type AiProvider } from "@app/ai-core";
import { AnthropicApiProvider, type AnthropicApiProviderOptions } from "@app/ai-core/anthropic-api";
import { buildDeps, DRAFT_AI_PROVIDER_OPTIONS, DRAFT_AI_TIMEOUT_MS, draftAssistantAiOf } from "./composition-root.ts";
import { startup } from "./startup.ts";
import type { UserAiCredentialSource } from "./contexts/ai-secrets/application/user-ai-credential-source.port.ts";
import { setupFakeGh } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/testing/fake-gh-setup.ts";
import { fakeMessagesFetch, messageResponse } from "./tools/translator/test-harness/fake-messages-fetch.ts";

// 095 D-7, AC-15: adapter `DraftAssistantAi` ở composition root (công thức 073) và provider của nhánh thật. Không mạng, không AI thật.

const TOKEN = "sk-mai-0123456789abcdefWXYZ";
const URL_ = "https://litellm.corp-test.local";
const CRED = { token: TOKEN, baseUrl: URL_, model: "claude-mai", authHeader: "x-api-key" as const };
const REQUEST = { systemPrompt: "sys", content: "{\"message\":\"x\"}", outputSchema: { type: "object" } };
const ready: UserAiCredentialSource = { resolveForUser: () => ({ ok: true, credential: CRED, keySource: "user" }) };

describe("095 draftAssistantAiOf", () => {
  it("status theo resolveForUser; thiếu key → lý do, không gọi provider", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [] });
    const missing: UserAiCredentialSource = { resolveForUser: () => ({ ok: false, reason: "base_url_needs_reentry" }) };
    expect(draftAssistantAiOf({ credentials: ready, provider }).status(7)).toBe("ready");
    const ai = draftAssistantAiOf({ credentials: missing, provider });
    expect(ai.status(7)).toBe("base_url_needs_reentry");
    expect(await ai.draft(7, REQUEST, {})).toEqual({ ok: false, reason: "base_url_needs_reentry" });
    expect(provider.requests).toHaveLength(0);
  });

  it("một lần gọi với credential cá nhân, hạn 60 giây; trả output + model", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [{ output: { kind: "clarify" }, model: "claude-mai" }] });
    expect(await draftAssistantAiOf({ credentials: ready, provider }).draft(7, REQUEST, {})).toEqual({ ok: true, output: { kind: "clarify" }, model: "claude-mai", keySource: "user" });
    expect(provider.requests).toEqual([{ ...REQUEST, timeoutMs: DRAFT_AI_TIMEOUT_MS, credential: CRED }]);
  });

  it.each([
    [new AiCallFailure("timeout"), "timeout"],
    [new AiCallFailure("key_rejected"), "key_rejected"],
    [new AiCallFailure("access_denied"), "access_denied"],
    [new AiCallFailure("rate_limited"), "rate_limited"],
    [new AiCallFailure("unreachable"), "unreachable"],
    [new AiCallFailure("bad_output"), "bad_output"],
    // 121 AC-5: cờ chạm trần output không lọt sang worklog
    [new AiCallFailure("bad_output", undefined, "stop=max_tokens", true), "bad_output"],
    [new AiCallFailure("aborted"), "aborted"],
    [new AiCallFailure("process_failed"), "failed"],
    [new AiCallFailure("credential_unsupported"), "failed"],
    [new Error("boom"), "failed"],
  ])("lỗi %s → %s (không ném)", async (error, reason) => {
    const provider: AiProvider = { id: "x", call: async () => Promise.reject(error) };
    expect(await draftAssistantAiOf({ credentials: ready, provider }).draft(7, REQUEST, {})).toEqual({ ok: false, reason, keySource: "user" });
  });

  it("221 báo lần gọi hỏng với lý do thật: key riêng bị từ chối là việc của người đó, key chung là AI hỏng; người dùng bỏ thì không báo", async () => {
    const reported: unknown[] = [];
    const errors = { report: (e: unknown) => void reported.push(e) };
    const call = (reason: ConstructorParameters<typeof AiCallFailure>[0], keySource: "user" | "app") =>
      draftAssistantAiOf({ credentials: { resolveForUser: () => ({ ok: true, credential: CRED, keySource }) }, provider: { id: "x", call: async () => Promise.reject(new AiCallFailure(reason)) }, errors }).draft(7, REQUEST, {});
    await call("key_rejected", "user");
    await call("key_rejected", "app");
    await call("timeout", "user");
    await call("aborted", "user");
    const base = { tool: "worklog-assistant", code: "ai_failed", userId: 7 };
    expect(reported).toEqual([{ ...base, kind: "input", detail: "key_rejected" }, { ...base, kind: "external", detail: "key_rejected" }, { ...base, kind: "external", detail: "timeout" }]);
  });

  it("signal đã huỷ → aborted", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [{ output: {} }] });
    const ctl = new AbortController();
    ctl.abort();
    expect(await draftAssistantAiOf({ credentials: ready, provider }).draft(7, REQUEST, { signal: ctl.signal })).toEqual({ ok: false, reason: "aborted", keySource: "user" });
  });
});

const APP_CRED = { token: "sk-app-0123456789abcdefAAAA", baseUrl: URL_, model: "app-m", authHeader: "bearer" as const };
const shared: UserAiCredentialSource = { resolveForUser: () => ({ ok: true, credential: APP_CRED, keySource: "app" }) };

describe("114 AC-11 draftAssistantAiOf theo nguồn key", () => {
  it("status ready khi chỉ có key chung; gọi bằng credential của key app, trả keySource app", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [{ output: { kind: "clarify" }, model: "app-m" }] });
    const ai = draftAssistantAiOf({ credentials: shared, provider });
    expect(ai.status(8)).toBe("ready");
    expect(await ai.draft(8, REQUEST, {})).toEqual({ ok: true, output: { kind: "clarify" }, model: "app-m", keySource: "app" });
    expect(provider.requests).toEqual([{ ...REQUEST, timeoutMs: DRAFT_AI_TIMEOUT_MS, credential: APP_CRED }]);
  });

  it.each(["key_rejected", "access_denied", "rate_limited"] as const)("key app: %s → failed (không dẫn tới trang Key AI); key riêng giữ mã 095", async (fail) => {
    const provider: AiProvider = { id: "x", call: async () => Promise.reject(new AiCallFailure(fail)) };
    expect(await draftAssistantAiOf({ credentials: shared, provider }).draft(8, REQUEST, {})).toEqual({ ok: false, reason: "failed", keySource: "app" });
    expect(await draftAssistantAiOf({ credentials: ready, provider }).draft(7, REQUEST, {})).toEqual({ ok: false, reason: fail, keySource: "user" });
  });

  it.each([
    [new AiCallFailure("timeout"), "timeout"],
    [new AiCallFailure("unreachable"), "unreachable"],
    [new AiCallFailure("bad_output"), "bad_output"],
    [new AiCallFailure("aborted"), "aborted"],
    [new AiCallFailure("process_failed"), "failed"],
    [new Error("boom"), "failed"],
  ])("key app: lỗi %s → %s như key riêng", async (error, reason) => {
    const provider: AiProvider = { id: "x", call: async () => Promise.reject(error) };
    expect(await draftAssistantAiOf({ credentials: shared, provider }).draft(8, REQUEST, {})).toEqual({ ok: false, reason, keySource: "app" });
  });

  it("thiếu key / base URL → lý do, không keySource, không gọi provider", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [] });
    for (const reason of ["key_not_set", "key_needs_reentry", "base_url_not_set", "base_url_needs_reentry"] as const) {
      const missing: UserAiCredentialSource = { resolveForUser: () => ({ ok: false, reason }) };
      expect(await draftAssistantAiOf({ credentials: missing, provider }).draft(8, REQUEST, {})).toEqual({ ok: false, reason });
    }
    expect(provider.requests).toHaveLength(0);
  });
});

describe("115 AC-10 draftAssistantAiOf truyền tính năng worklog; shared_key_off đi qua như lý do key", () => {
  it("status và draft gọi resolveForUser với \"worklog\"", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [{ output: { kind: "clarify" }, model: "m" }] });
    const asked: [number, string][] = [];
    const spy: UserAiCredentialSource = { resolveForUser: (userId, feature) => (asked.push([userId, feature]), { ok: true, credential: CRED, keySource: "user" }) };
    const ai = draftAssistantAiOf({ credentials: spy, provider });
    expect(ai.status(7)).toBe("ready");
    await ai.draft(8, REQUEST, {});
    expect(asked).toEqual([
      [7, "worklog"],
      [8, "worklog"],
    ]);
  });
  it("shared_key_off → status shared_key_off; draft { ok: false, reason } không keySource, không gọi provider", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [] });
    const off: UserAiCredentialSource = { resolveForUser: () => ({ ok: false, reason: "shared_key_off" }) };
    const ai = draftAssistantAiOf({ credentials: off, provider });
    expect(ai.status(8)).toBe("shared_key_off");
    expect(await ai.draft(8, REQUEST, {})).toEqual({ ok: false, reason: "shared_key_off" });
    expect(provider.requests).toHaveLength(0);
  });
});

describe("095 nhánh thật: một AnthropicApiProvider { 60 giây, 4096 token } gọi bằng key cá nhân của người gửi", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "ghit-095-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("lượt chat → POST <baseUrl>/v1/messages với token + model của key cá nhân; không log token hay nội dung", async () => {
    writeFileSync(path.join(dir, "config.json"), JSON.stringify({ project: { owner: "o", number: 1 }, pollIntervalMin: 5, claudeCliConfig: path.join(dir, "missing-cli.json") }));
    const started = startup({ env: { GH_HOST: "ghes.example.test", APP_DATA_DIR: dir }, platform: process.platform, homedir: "/unused", acquireLock: () => ({ ok: true as const, release: () => {} }) });
    if (!started.ok) throw new Error(started.lines.join("\n"));
    const fake = setupFakeGh({ project: { owner: "o", ownerType: "org", number: 1, title: "P" }, statusField: { name: "Status", kind: "single_select", options: [] }, items: [] }, "ok", {}, { GH_HOST: "ghes.example.test" });
    const output = { kind: "clarify", message: "Bạn làm bao lâu?", operations: [] };
    const api = fakeMessagesFetch(() => messageResponse(JSON.stringify(output), { model: "claude-mai" }));
    const options: AnthropicApiProviderOptions[] = [];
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
      createDraftAiProvider: (o) => {
        options.push(o);
        return new AnthropicApiProvider({ ...o, fetch: api.fetch });
      },
    });
    try {
      expect(options).toEqual([DRAFT_AI_PROVIDER_OPTIONS]);
      expect(DRAFT_AI_PROVIDER_OPTIONS).toEqual({ defaultTimeoutMs: 60_000, maxOutputTokens: 4096 });
      expect(await deps.worklogAssistant.sendChatMessage.send(7, { text: "sửa form", boardDate: "2026-12-11" })).toMatchObject({ ok: false, error: "ai_unavailable" });
      expect(api.sent).toHaveLength(0);
      expect(deps.aiSettings.saveBaseUrl.save(URL_, 1)).toEqual({ ok: true });
      expect(deps.accountAiKey.saveKey.save(7, { token: TOKEN, model: "claude-mai", authHeader: "x-api-key" })).toEqual({ ok: true });
      const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
      const r = await deps.worklogAssistant.sendChatMessage.send(7, { text: "sửa form", boardDate: today });
      expect(r).toMatchObject({ ok: true, focusDate: null, changedDates: [] });
      expect(api.sent).toHaveLength(1);
      expect(api.sent[0]?.url).toBe(`${URL_}/v1/messages`);
      expect(api.sent[0]?.headers.get("x-api-key")).toBe(TOKEN);
      expect(api.sent[0]?.body.model).toBe("claude-mai");
      // 114: xoá key riêng, admin lưu key app → lượt sau dùng key chung (không khởi động lại).
      expect(deps.accountAiKey.deleteKey.delete(7)).toEqual({ deleted: true });
      expect(deps.aiSettings.saveAppKey.save({ token: "sk-app-0123456789abcdefAAAA", model: "app-m" }, 1)).toEqual({ ok: true });
      expect(await deps.worklogAssistant.sendChatMessage.send(7, { text: "sửa form", boardDate: today })).toMatchObject({ ok: true });
      expect(api.sent).toHaveLength(2);
      expect(api.sent[1]?.headers.get("authorization")).toBe("Bearer sk-app-0123456789abcdefAAAA");
      expect(api.sent[1]?.body.model).toBe("app-m");
      const aiLines = lines.filter((l) => l.startsWith("[worklog-ai] "));
      expect(aiLines).toEqual([
        expect.stringMatching(/^\[worklog-ai\] TURN user=7 failed=key_not_set ms=\d+$/),
        expect.stringMatching(/^\[worklog-ai\] TURN user=7 kind=clarify ops=0 ex=0 ms=\d+ key=user$/),
        expect.stringMatching(/^\[worklog-ai\] TURN user=7 kind=clarify ops=0 ex=0 ms=\d+ key=app$/),
      ]);
      expect(lines.join("\n")).not.toMatch(/sk-mai|sk-app|0123456789abcdef|sửa form|claude-mai|app-m/);
    } finally {
      deps.storage.close();
    }
  });
});
