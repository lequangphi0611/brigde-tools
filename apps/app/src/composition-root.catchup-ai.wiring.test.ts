import { describe, expect, it } from "vitest";
import { AiCallFailure, FakeAiProvider, type AiProvider } from "@app/ai-core";
import { AnthropicApiProvider, DEFAULT_MAX_OUTPUT_TOKENS, type AnthropicApiProviderOptions } from "@app/ai-core/anthropic-api";
import { buildRealCatchupAi, CATCHUP_AI_PROVIDER_OPTIONS, CATCHUP_AI_TIMEOUT_MS, catchupAiOf, type CatchupCredential } from "./composition-root.ts";
import { baseUrlFingerprint } from "./contexts/ai-secrets/infrastructure/base-url-fingerprint.ts";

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
  it("dựng AnthropicApiProvider với tuỳ chọn của Slack Catchup (180 giây, trần output mặc định)", () => {
    const made: { options: AnthropicApiProviderOptions; provider: AiProvider }[] = [];
    buildRealCatchupAi({
      credential: ready(),
      confirmedGateway: confirmedA,
      createProvider: (options) => {
        const provider = new AnthropicApiProvider(options);
        made.push({ options, provider });
        return provider;
      },
    });
    expect(made).toHaveLength(1);
    expect(made[0]?.options).toEqual({ defaultTimeoutMs: 180_000, maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS });
    expect(made[0]?.options).toBe(CATCHUP_AI_PROVIDER_OPTIONS);
    expect(made[0]?.provider.id).toBe("anthropic-api");
  });

  it("mặc định (không createProvider) vẫn kiểm khoá gateway trước khi tới mạng", async () => {
    const ai = buildRealCatchupAi({ credential: ready(), confirmedGateway: () => null });
    expect(await ai.call(REQUEST, {})).toEqual({ ok: false, reason: "gateway_not_confirmed" });
  });
});
