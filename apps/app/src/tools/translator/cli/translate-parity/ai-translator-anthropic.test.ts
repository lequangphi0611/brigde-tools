import { checkCliConfig, type CliConfig } from "@app/ai-core";
import { runTranslatorContract } from "@app/core-translate/testing";
import { describe, expect, it } from "vitest";
import { buildParityTranslators, parityApiProviderOptions } from "../../../../composition-root.ts";
import { fakeMessagesFetch } from "../../test-harness/fake-messages-fetch.ts";

const CRED = { token: "sk-test-TOKEN-070", baseUrl: "https://litellm.corp-test.local/gw", model: "corp/Fast-Alias@2", authHeader: "bearer" } as const;

function cliConfig(extra: object = {}): CliConfig {
  const r = checkCliConfig({ command: process.execPath, timeoutSeconds: 40, maxInputChars: 30_000, ...extra });
  if (!r.ok) throw new Error(r.problem);
  return r.config;
}

/** Phía API của `translate-parity` đúng như composition root lắp: `AiTranslator(AnthropicApiProvider(fetch giả), maxInputChars, CRED)`. */
function apiTranslator(fetch = fakeMessagesFetch().fetch) {
  return buildParityTranslators({ config: cliConfig(), credential: CRED, fetch, measure: (_side, p) => p }).translators["anthropic-api"];
}

// 070 AC-5: AiTranslator + AnthropicApiProvider (fetch giả) qua bộ hợp đồng Translator.
runTranslatorContract("AiTranslator(AnthropicApiProvider, fetch giả, CRED)", { create: () => apiTranslator(), model: "corp/fast-reported" });

describe("phía API của translate-parity (070 AC-5, AC-7)", () => {
  it("mọi request tới <baseUrl>/v1/messages với model của credential, header bearer", async () => {
    const f = fakeMessagesFetch();
    await apiTranslator(f.fetch).translate({ direction: { from: "ja", to: "vi" }, segments: [{ id: "title", text: "ログイン" }], context: { glossary: [] } });
    expect(f.sent).toHaveLength(1);
    expect(f.sent[0]!.url).toBe(`${CRED.baseUrl}/v1/messages`);
    expect(f.sent[0]!.method).toBe("POST");
    expect(f.sent[0]!.body.model).toBe(CRED.model);
    expect(f.sent[0]!.headers.get("authorization")).toBe(`Bearer ${CRED.token}`);
  });

  it("defaultTimeoutMs = timeoutSeconds × 1000; maxOutputTokens = --max-tokens hoặc mặc định 16 384", () => {
    const fetch = fakeMessagesFetch().fetch;
    expect(parityApiProviderOptions({ config: cliConfig({ timeoutSeconds: 45 }), fetch })).toEqual({ fetch, defaultTimeoutMs: 45_000, maxOutputTokens: 16_384 });
    expect(parityApiProviderOptions({ config: cliConfig(), fetch, maxOutputTokens: 8192 }).maxOutputTokens).toBe(8192);
    expect(buildParityTranslators({ config: cliConfig(), credential: CRED, fetch, maxOutputTokens: 8192, measure: (_s, p) => p }).apiMaxOutputTokens).toBe(8192);
  });

  it("--max-tokens tới body max_tokens; chia lô theo maxInputChars của cấu hình CLI", async () => {
    const f = fakeMessagesFetch();
    const t = buildParityTranslators({ config: cliConfig({ maxInputChars: 1000 }), credential: CRED, fetch: f.fetch, maxOutputTokens: 8192, measure: (_s, p) => p }).translators["anthropic-api"];
    await t.translate({
      direction: { from: "ja", to: "vi" },
      segments: [
        { id: "a", text: "あ".repeat(400) },
        { id: "b", text: "い".repeat(400) },
        { id: "c", text: "う".repeat(400) },
      ],
      context: { glossary: [] },
    });
    expect(f.sent.length).toBeGreaterThan(1);
    for (const s of f.sent) expect(s.body.max_tokens).toBe(8192);
  });
});
