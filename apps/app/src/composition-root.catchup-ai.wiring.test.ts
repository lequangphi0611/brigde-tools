import { describe, expect, it } from "vitest";
import { AiCallFailure, FakeAiProvider, type AiProvider } from "@app/ai-core";
import { DEFAULT_MAX_OUTPUT_TOKENS } from "@app/ai-core/anthropic-api";
import { buildRealCatchupAi, CATCHUP_AI_PROVIDER_OPTIONS, CATCHUP_AI_TIMEOUT_MS, catchupAiOf, type CatchupCredential } from "./composition-root.ts";
import { baseUrlFingerprint } from "./contexts/ai-secrets/infrastructure/base-url-fingerprint.ts";
import { fakeMessagesFetch, messageResponse } from "./tools/translator/test-harness/fake-messages-fetch.ts";

// 146 AC-8, AC-9 (ADR-0062): adapter `CatchupAi` ở composition root: khoá gateway theo dấu vân base URL của chính credential dùng để gọi,
// chỉ provider `anthropic-api`. Không mạng, không AI thật.

const URL_A = "https://litellm.corp-test.local";
const URL_B = "https://other-gateway.example";
const CRED = { token: "sk-app-0123456789abcdefAAAA", baseUrl: URL_A, model: "claude-mai", authHeader: "bearer" as const };
const REQUEST = { systemPrompt: "sys", content: "{\"messages\":[]}", outputSchema: { type: "object" } };
const ready = (cred = CRED): (() => CatchupCredential) => () => ({ ok: true, credential: cred });
const confirmedA = (): string => baseUrlFingerprint(URL_A);

describe("146 catchupAiOf: khoá gateway", () => {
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

describe("146 buildRealCatchupAi: chỉ provider anthropic-api", () => {
  it("tuỳ chọn của Slack Catchup: 180 giây, trần output mặc định của provider", () => {
    expect(CATCHUP_AI_PROVIDER_OPTIONS).toEqual({ defaultTimeoutMs: 180_000, maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS });
    expect(CATCHUP_AI_TIMEOUT_MS).toBe(180_000);
  });

  it("gọi qua Messages API của chính gateway đã xác nhận (POST <baseUrl>/v1/messages) bằng token của credential", async () => {
    const api = fakeMessagesFetch(() => messageResponse(JSON.stringify({ points: [], threads: [] }), { model: "claude-mai" }));
    const ai = buildRealCatchupAi({ credential: ready(), confirmedGateway: confirmedA, fetch: api.fetch });
    expect(await ai.call(REQUEST, {})).toEqual({ ok: true, output: { points: [], threads: [] }, model: "claude-mai" });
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
