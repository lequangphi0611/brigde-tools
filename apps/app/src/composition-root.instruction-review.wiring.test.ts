import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AiCallFailure, FakeAiProvider, type AiProvider } from "@app/ai-core";
import { AnthropicApiProvider, type AnthropicApiProviderOptions } from "@app/ai-core/anthropic-api";
import { buildDeps, DRAFT_AI_PROVIDER_OPTIONS, INSTRUCTION_REVIEW_PROVIDER_OPTIONS, INSTRUCTION_REVIEW_TIMEOUT_MS, instructionReviewAiOf } from "./composition-root.ts";
import { startup } from "./startup.ts";
import type { UserAiCredentialSource } from "./contexts/ai-secrets/application/user-ai-credential-source.port.ts";
import { INSTRUCTION_REVIEW_OUTPUT_SCHEMA, INSTRUCTION_REVIEW_SYSTEM_PROMPT } from "./tools/worklog-assistant/contexts/logging-rules/domain/instruction-review.ts";
import { setupFakeGh } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/testing/fake-gh-setup.ts";
import { fakeMessagesFetch, messageResponse } from "./tools/translator/test-harness/fake-messages-fetch.ts";

// 098 D-4, AC-10: adapter `InstructionReviewAi` ở composition root (cùng công thức 095) và provider riêng của nhánh thật. Không mạng, không AI thật.

const TOKEN = "sk-mai-0123456789abcdefWXYZ";
const URL_ = "https://litellm.corp-test.local";
const CRED = { token: TOKEN, baseUrl: URL_, model: "claude-mai", authHeader: "x-api-key" as const };
const REQUEST = { systemPrompt: "sys", content: "{\"instruction\":\"x\"}", outputSchema: { type: "object" } };
const ready: UserAiCredentialSource = { resolveForUser: () => ({ ok: true, credential: CRED, keySource: "user" }) };

describe("098 instructionReviewAiOf", () => {
  it("thiếu key → lý do, không gọi provider", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [] });
    const missing: UserAiCredentialSource = { resolveForUser: () => ({ ok: false, reason: "key_not_set" }) };
    expect(await instructionReviewAiOf({ credentials: missing, provider }).review(7, REQUEST, {})).toEqual({ ok: false, reason: "key_not_set" });
    expect(provider.requests).toHaveLength(0);
  });

  it("đúng một lần gọi với credential cá nhân, hạn INSTRUCTION_REVIEW_TIMEOUT_MS (90 giây); trả output + model", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [{ output: { findings: [] }, model: "claude-mai" }] });
    expect(await instructionReviewAiOf({ credentials: ready, provider }).review(7, REQUEST, {})).toEqual({ ok: true, output: { findings: [] }, model: "claude-mai", keySource: "user" });
    expect(INSTRUCTION_REVIEW_TIMEOUT_MS).toBe(90_000);
    expect(provider.requests).toEqual([{ ...REQUEST, timeoutMs: INSTRUCTION_REVIEW_TIMEOUT_MS, credential: CRED }]);
  });

  it.each([
    [new AiCallFailure("timeout"), "timeout"],
    [new AiCallFailure("key_rejected"), "key_rejected"],
    [new AiCallFailure("access_denied"), "access_denied"],
    [new AiCallFailure("rate_limited"), "rate_limited"],
    [new AiCallFailure("unreachable"), "unreachable"],
    [new AiCallFailure("bad_output"), "bad_output"],
    [new AiCallFailure("aborted"), "aborted"],
    [new AiCallFailure("process_failed"), "failed"],
    [new AiCallFailure("credential_unsupported"), "failed"],
    [new Error("boom"), "failed"],
  ])("lỗi %s → %s (không ném, như 095)", async (error, reason) => {
    const provider: AiProvider = { id: "x", call: async () => Promise.reject(error) };
    expect(await instructionReviewAiOf({ credentials: ready, provider }).review(7, REQUEST, {})).toEqual({ ok: false, reason, keySource: "user" });
  });

  it("signal đã huỷ → aborted", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [{ output: {} }] });
    const ctl = new AbortController();
    ctl.abort();
    expect(await instructionReviewAiOf({ credentials: ready, provider }).review(7, REQUEST, { signal: ctl.signal })).toEqual({ ok: false, reason: "aborted", keySource: "user" });
  });
});

const APP_CRED = { token: "sk-app-0123456789abcdefAAAA", baseUrl: URL_, model: "app-m", authHeader: "bearer" as const };
const shared: UserAiCredentialSource = { resolveForUser: () => ({ ok: true, credential: APP_CRED, keySource: "app" }) };

describe("114 AC-11 instructionReviewAiOf theo nguồn key", () => {
  it("gọi bằng credential của key app, trả keySource app", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [{ output: { findings: [] }, model: "app-m" }] });
    expect(await instructionReviewAiOf({ credentials: shared, provider }).review(8, REQUEST, {})).toEqual({ ok: true, output: { findings: [] }, model: "app-m", keySource: "app" });
    expect(provider.requests).toEqual([{ ...REQUEST, timeoutMs: INSTRUCTION_REVIEW_TIMEOUT_MS, credential: APP_CRED }]);
  });

  it.each(["key_rejected", "access_denied", "rate_limited"] as const)("key app: %s → failed; key riêng giữ mã", async (fail) => {
    const provider: AiProvider = { id: "x", call: async () => Promise.reject(new AiCallFailure(fail)) };
    expect(await instructionReviewAiOf({ credentials: shared, provider }).review(8, REQUEST, {})).toEqual({ ok: false, reason: "failed", keySource: "app" });
    expect(await instructionReviewAiOf({ credentials: ready, provider }).review(7, REQUEST, {})).toEqual({ ok: false, reason: fail, keySource: "user" });
  });

  it.each([
    [new AiCallFailure("timeout"), "timeout"],
    [new AiCallFailure("unreachable"), "unreachable"],
    [new AiCallFailure("bad_output"), "bad_output"],
    [new AiCallFailure("aborted"), "aborted"],
  ])("key app: lỗi %s → %s như key riêng", async (error, reason) => {
    const provider: AiProvider = { id: "x", call: async () => Promise.reject(error) };
    expect(await instructionReviewAiOf({ credentials: shared, provider }).review(8, REQUEST, {})).toEqual({ ok: false, reason, keySource: "app" });
  });
});

describe("098 nhánh thật: một AnthropicApiProvider riêng { 90 giây, 8192 token } gọi bằng key cá nhân của người bấm", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "ghit-098-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("xem lại instruction → POST <baseUrl>/v1/messages với token + model của key cá nhân, schema/prompt của 098; dòng log REVIEW chỉ mã/số", async () => {
    writeFileSync(path.join(dir, "config.json"), JSON.stringify({ project: { owner: "o", number: 1 }, pollIntervalMin: 5, claudeCliConfig: path.join(dir, "missing-cli.json") }));
    const started = startup({ env: { GH_HOST: "ghes.example.test", APP_DATA_DIR: dir }, platform: process.platform, homedir: "/unused", acquireLock: () => ({ ok: true as const, release: () => {} }) });
    if (!started.ok) throw new Error(started.lines.join("\n"));
    const fake = setupFakeGh({ project: { owner: "o", ownerType: "org", number: 1, title: "P" }, statusField: { name: "Status", kind: "single_select", options: [] }, items: [] }, "ok", {}, { GH_HOST: "ghes.example.test" });
    const output = { findings: [{ kind: "vague", text: "Chưa rõ.", project: null }], rewrite: "Họp: log vào ticket họp." };
    const api = fakeMessagesFetch(() => messageResponse(JSON.stringify(output), { model: "claude-mai" }));
    const draftOptions: AnthropicApiProviderOptions[] = [];
    const reviewOptions: AnthropicApiProviderOptions[] = [];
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
        draftOptions.push(o);
        return new AnthropicApiProvider(o);
      },
      createInstructionReviewAiProvider: (o) => {
        reviewOptions.push(o);
        return new AnthropicApiProvider({ ...o, fetch: api.fetch });
      },
    });
    try {
      expect(draftOptions).toEqual([DRAFT_AI_PROVIDER_OPTIONS]);
      expect(reviewOptions).toEqual([INSTRUCTION_REVIEW_PROVIDER_OPTIONS]);
      expect(INSTRUCTION_REVIEW_PROVIDER_OPTIONS).toEqual({ defaultTimeoutMs: 90_000, maxOutputTokens: 8192 });
      const command = { instruction: "Họp log vào ticket họp", rows: [] };
      expect(await deps.worklogAssistant.reviewInstruction.review(7, command)).toEqual({ ok: false, error: "ai_unavailable", reason: "key_not_set" });
      expect(api.sent).toHaveLength(0);
      expect(deps.aiSettings.saveBaseUrl.save(URL_, 1)).toEqual({ ok: true });
      expect(deps.accountAiKey.saveKey.save(7, { token: TOKEN, model: "claude-mai", authHeader: "x-api-key" })).toEqual({ ok: true });
      expect(await deps.worklogAssistant.reviewInstruction.review(7, command)).toEqual({
        ok: true,
        instruction: "Họp log vào ticket họp",
        findings: [{ kind: "vague", text: "Chưa rõ.", project: null }],
        rewrite: "Họp: log vào ticket họp.",
      });
      expect(api.sent).toHaveLength(1);
      expect(api.sent[0]?.url).toBe(`${URL_}/v1/messages`);
      expect(api.sent[0]?.headers.get("x-api-key")).toBe(TOKEN);
      expect(api.sent[0]?.body.model).toBe("claude-mai");
      expect(api.sent[0]?.body.max_tokens).toBe(8192);
      expect(JSON.stringify(api.sent[0]?.body)).toContain(JSON.stringify(INSTRUCTION_REVIEW_SYSTEM_PROMPT).slice(1, 60));
      expect(JSON.stringify(api.sent[0]?.body)).toContain(JSON.stringify(INSTRUCTION_REVIEW_OUTPUT_SCHEMA.properties.findings.items.properties.kind));
      const aiLines = lines.filter((l) => l.startsWith("[worklog-ai] "));
      expect(aiLines).toEqual([
        expect.stringMatching(/^\[worklog-ai\] REVIEW user=7 failed=key_not_set ms=\d+$/),
        expect.stringMatching(/^\[worklog-ai\] REVIEW user=7 findings=1 rewrite=1 ms=\d+ key=user$/),
      ]);
      expect(lines.join("\n")).not.toMatch(/sk-mai|0123456789abcdef|Họp|claude-mai/);
    } finally {
      deps.storage.close();
    }
  });
});

describe("115 AC-10 instructionReviewAiOf truyền tính năng worklog; shared_key_off đi qua như lý do key", () => {
  it("review gọi resolveForUser với \"worklog\"; shared_key_off → { ok: false, reason } không keySource, không gọi provider", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [] });
    const asked: [number, string][] = [];
    const off: UserAiCredentialSource = { resolveForUser: (userId, feature) => (asked.push([userId, feature]), { ok: false, reason: "shared_key_off" }) };
    expect(await instructionReviewAiOf({ credentials: off, provider }).review(8, REQUEST, {})).toEqual({ ok: false, reason: "shared_key_off" });
    expect(asked).toEqual([[8, "worklog"]]);
    expect(provider.requests).toHaveLength(0);
  });
});
