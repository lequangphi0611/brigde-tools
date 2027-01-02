import { describe, expect, it } from "vitest";
import { AiCallFailure, FakeAiProvider, type AiProvider } from "@app/ai-core";
import { DEFAULT_MAX_OUTPUT_TOKENS } from "@app/ai-core/anthropic-api";
import { buildRealCatchupAi, CATCHUP_AI_PROVIDER_OPTIONS, CATCHUP_AI_TIMEOUT_MS, catchupAiOf, catchupMemoAiOf, type CatchupCredential } from "./composition-root.ts";
import type { SettingStore } from "./shared/ports/setting-store.port.ts";
import { MemoAiCalls } from "./tools/slack-catchup/contexts/catchup/application/memo-ai-calls.ts";
import { GATEWAY_CONFIRMATION_SETTING_KEY } from "./tools/slack-catchup/contexts/catchup/application/source-settings.ts";
import { baseUrlFingerprint } from "./contexts/ai-secrets/infrastructure/base-url-fingerprint.ts";
import { fakeMessagesFetch, messageResponse } from "./tools/translator/test-harness/fake-messages-fetch.ts";

// 171 AC-8, AC-9 (ADR-0071): adapter `CatchupAi` ở composition root: khoá gateway theo dấu vân base URL của chính credential dùng để gọi,
// chỉ provider `anthropic-api`. Không mạng, không AI thật.

const URL_A = "https://litellm.corp-test.local";
const URL_B = "https://other-gateway.example";
const CRED = { token: "sk-app-0123456789abcdefAAAA", baseUrl: URL_A, model: "claude-mai", authHeader: "bearer" as const };
const REQUEST = { systemPrompt: "sys", content: "{\"messages\":[]}", outputSchema: { type: "object" } };
const ready = (cred = CRED): (() => CatchupCredential) => () => ({ ok: true, credential: cred });
const confirmedA = (): string => baseUrlFingerprint(URL_A);

describe("171 catchupAiOf: khoá gateway", () => {
  it("dấu vân khớp: một lần gọi provider bằng đúng credential đó, hạn CATCHUP_AI_TIMEOUT_MS; trả output + model", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [{ output: { points: [], threads: [] }, model: "claude-mai" }] });
    const ai = catchupAiOf({ credential: ready(), confirmedGateway: confirmedA, provider });
    expect(await ai.call(REQUEST, {})).toEqual({ ok: true, output: { points: [], threads: [] }, model: "claude-mai" });
    expect(provider.requests).toEqual([{ ...REQUEST, timeoutMs: CATCHUP_AI_TIMEOUT_MS, credential: CRED }]);
  });

  it("chưa xác nhận gateway → gateway_not_confirmed, không gọi provider", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [{ output: {} }] });
    expect(await catchupAiOf({ credential: ready(), confirmedGateway: () => null, provider }).call(REQUEST, {})).toEqual({ ok: false, reason: "gateway_not_confirmed" });
    expect(provider.requests).toHaveLength(0);
  });

  it("base URL đổi sau lần xác nhận → gateway_changed, không gọi provider (đọc lại credential mỗi lần gọi)", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [{ output: {} }, { output: {} }] });
    let cred = CRED;
    const ai = catchupAiOf({ credential: () => ({ ok: true, credential: cred }), confirmedGateway: confirmedA, provider });
    expect((await ai.call(REQUEST, {})).ok).toBe(true);
    cred = { ...CRED, baseUrl: URL_B };
    expect(await ai.call(REQUEST, {})).toEqual({ ok: false, reason: "gateway_changed" });
    expect(provider.requests).toHaveLength(1);
  });

  it("mỗi lần gọi giải credential đúng một lần; provider nhận đúng credential đã so dấu vân", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [{ output: {} }] });
    const urls = [URL_A, URL_B];
    let resolved = 0;
    const credential = (): CatchupCredential => ({ ok: true, credential: { ...CRED, baseUrl: urls[resolved++] ?? URL_B } });
    expect((await catchupAiOf({ credential, confirmedGateway: confirmedA, provider }).call(REQUEST, {})).ok).toBe(true);
    expect(resolved).toBe(1);
    expect(provider.requests.map((r) => r.credential?.baseUrl)).toEqual([URL_A]);
  });

  it("credential hay dấu vân đã xác nhận ném lỗi → failed, không ném, không gọi provider", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [{ output: {} }] });
    const boom = (): never => {
      throw new Error("db");
    };
    expect(await catchupAiOf({ credential: boom, confirmedGateway: confirmedA, provider }).call(REQUEST, {})).toEqual({ ok: false, reason: "failed" });
    expect(await catchupAiOf({ credential: ready(), confirmedGateway: boom, provider }).call(REQUEST, {})).toEqual({ ok: false, reason: "failed" });
    expect(provider.requests).toHaveLength(0);
  });

  it("credential chưa dùng được → lý do của kho, không gọi provider", async () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [] });
    for (const reason of ["key_not_set", "base_url_not_set", "base_url_needs_reentry", "shared_key_off"] as const) {
      expect(await catchupAiOf({ credential: () => ({ ok: false, reason }), confirmedGateway: confirmedA, provider }).call(REQUEST, {})).toEqual({ ok: false, reason });
    }
    expect(provider.requests).toHaveLength(0);
  });

  it("225: lần gọi hỏng nói key nào đã dùng", async () => {
    const provider: AiProvider = { id: "x", call: async () => Promise.reject(new AiCallFailure("key_rejected")) };
    const credential = (): CatchupCredential => ({ ok: true, credential: CRED, keySource: "user" });
    expect(await catchupAiOf({ credential, confirmedGateway: confirmedA, provider }).call(REQUEST, {})).toEqual({ ok: false, reason: "key_rejected", keySource: "user" });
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
  ])("lỗi %s → %s (không ném)", async (error, reason) => {
    const provider: AiProvider = { id: "x", call: async () => Promise.reject(error) };
    expect(await catchupAiOf({ credential: ready(), confirmedGateway: confirmedA, provider }).call(REQUEST, {})).toEqual({ ok: false, reason });
  });
});

describe("176 số đo, số giây chờ và AI tạo memo theo người dùng", () => {
  it("AC-8 trả số token của lần gọi; provider không báo số token đầu vào thì null", async () => {
    const step = (usage: { outputTokens: number; inputTokens?: number }) => new FakeAiProvider({ acceptsCredential: true, script: [{ output: {}, usage }] });
    const call = async (provider: AiProvider) => catchupAiOf({ credential: ready(), confirmedGateway: confirmedA, provider }).call(REQUEST, {});
    expect(await call(step({ inputTokens: 900, outputTokens: 40 }))).toMatchObject({ ok: true, usage: { inputTokens: 900, outputTokens: 40 } });
    expect(await call(step({ outputTokens: 40 }))).toMatchObject({ ok: true, usage: { inputTokens: null, outputTokens: 40 } });
  });

  it("AC-6 gateway bảo chờ: trả số giây cùng lý do", async () => {
    const provider: AiProvider = { id: "x", call: async () => Promise.reject(new AiCallFailure("rate_limited", undefined, undefined, false, 12)) };
    expect(await catchupAiOf({ credential: ready(), confirmedGateway: confirmedA, provider }).call(REQUEST, {})).toEqual({ ok: false, reason: "rate_limited", retryAfterSec: 12 });
  });

  const memoAi = (provider: AiProvider, confirmed: string | null, cred: () => typeof CRED = () => CRED) => {
    const asked: Array<[number, string]> = [];
    const values = new Map<string, string>();
    const settings: SettingStore = { get: (k) => values.get(k) ?? null, set: (k, v) => void values.set(k, v), delete: (k) => void values.delete(k) };
    if (confirmed !== null) settings.set(GATEWAY_CONFIRMATION_SETTING_KEY, JSON.stringify({ fingerprint: confirmed, confirmedAt: "2026-12-24T00:00:00.000Z", confirmedBy: 1 }));
    const source = catchupMemoAiOf({
      credentials: { resolveForUser: (userId, feature) => (asked.push([userId, feature]), { ok: true, credential: cred(), keySource: "user" }) },
      settings,
      build: (w) => catchupAiOf({ ...w, provider }),
    });
    return { source, asked };
  };

  it("AC-2 kiểm trước: đúng người gọi, đúng tính năng; chưa xác nhận gateway thì có lý do, không gọi provider", () => {
    const provider = new FakeAiProvider({ acceptsCredential: true, script: [] });
    const ok = memoAi(provider, confirmedA());
    expect([ok.source.unavailableFor(7), ok.asked]).toEqual([null, [[7, "slack-catchup"]]]);
    expect(memoAi(provider, null).source.unavailableFor(7)).toBe("gateway_not_confirmed");
    expect(memoAi(provider, "00000000").source.unavailableFor(7)).toBe("gateway_changed");
    expect(provider.requests).toHaveLength(0);
  });

  it("AC-5, AC-6 khoá gateway kiểm lại ở từng request, kể cả lần gọi song song và lần gửi lại (ADR-0071)", async () => {
    let cred = CRED;
    const sent: string[] = [];
    const provider: AiProvider = {
      id: "x",
      call: async (r) => {
        sent.push(r.credential?.baseUrl ?? "");
        return Promise.reject(new AiCallFailure("rate_limited", undefined, undefined, false, 1));
      },
    };
    const { source, asked } = memoAi(provider, confirmedA(), () => cred);
    let now = 0;
    const calls = new MemoAiCalls(source.forUser(7), {
      // Base URL đổi đúng lúc đang chờ gateway.
      wait: async (ms) => ((cred = { ...CRED, baseUrl: URL_B }), void (now += ms)),
      now: () => now,
      signal: new AbortController().signal,
    });
    const results = await Promise.all(["ch1", "ch2"].map((c) => calls.of("summarize", c).call(REQUEST, {})));
    expect(results.map((r) => (r.ok ? "ok" : r.reason))).toEqual(["gateway_changed", "gateway_changed"]);
    expect(sent).toEqual([URL_A, URL_A]);
    expect(asked.length).toBeGreaterThan(2);
  });
});

describe("171 buildRealCatchupAi: chỉ provider anthropic-api", () => {
  it("tuỳ chọn của Slack Catchup: 180 giây, trần output mặc định của provider", () => {
    expect(CATCHUP_AI_PROVIDER_OPTIONS).toEqual({ defaultTimeoutMs: 180_000, maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS });
    expect(CATCHUP_AI_TIMEOUT_MS).toBe(180_000);
  });

  it("gọi qua Messages API của chính gateway đã xác nhận (POST <baseUrl>/v1/messages) bằng token của credential", async () => {
    const api = fakeMessagesFetch(() => messageResponse(JSON.stringify({ points: [], threads: [] }), { model: "claude-mai" }));
    const ai = buildRealCatchupAi({ credential: ready(), confirmedGateway: confirmedA, fetch: api.fetch });
    expect(await ai.call(REQUEST, {})).toEqual({ ok: true, output: { points: [], threads: [] }, model: "claude-mai", usage: { inputTokens: 1, outputTokens: 1 } });
    expect(api.sent).toHaveLength(1);
    expect(api.sent[0]?.url).toBe(`${URL_A}/v1/messages`);
    expect(api.sent[0]?.headers.get("authorization")).toBe(`Bearer ${CRED.token}`);
  });

  it("chưa xác nhận hoặc base URL đổi: không request nào tới mạng", async () => {
    const api = fakeMessagesFetch(() => messageResponse("{}"));
    expect(await buildRealCatchupAi({ credential: ready(), confirmedGateway: () => null, fetch: api.fetch }).call(REQUEST, {})).toEqual({ ok: false, reason: "gateway_not_confirmed" });
    expect(await buildRealCatchupAi({ credential: ready({ ...CRED, baseUrl: URL_B }), confirmedGateway: confirmedA, fetch: api.fetch }).call(REQUEST, {})).toEqual({ ok: false, reason: "gateway_changed" });
    expect(api.sent).toHaveLength(0);
  });
});
