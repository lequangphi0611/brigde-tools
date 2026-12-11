import { afterEach, describe, expect, it, vi } from "vitest";
import { AiCallFailure } from "../../application/ai-call-failure.ts";
import type { AiCallRequest, AiCredential } from "../../application/ai-provider.port.ts";
import { AnthropicApiProvider, type AnthropicApiProviderOptions } from "./anthropic-api-provider.ts";
import type { FetchLike } from "./litellm-probe-client.ts";

const CRED = { token: "sk-test-TOKEN-069", baseUrl: "https://litellm.corp-test.local/gw", model: "corp/Fast-Alias@2" } satisfies AiCredential;
const CRED2 = { token: "sk-test-OTHER-0692", baseUrl: "https://gw2.corp-test.local", model: "corp/Other-Alias", authHeader: "x-api-key" } satisfies AiCredential;
const CONTENT = "バグを修正してください\n```ts\nconst a = 1;\n```\n[手順](https://example.test/a)";
const SYSTEM = "SYSTEM-PROMPT-069";
const SCHEMA = { type: "object", properties: { segments: { type: "array" } }, required: ["segments"], additionalProperties: false };

interface Sent {
  url: string;
  method: string;
  headers: Headers;
  body: Record<string, unknown>;
  signal: AbortSignal | null | undefined;
}

function recorder(respond: (n: number, sent: Sent) => Response | Promise<Response>) {
  const sent: Sent[] = [];
  const fetch: FetchLike = async (input, init) => {
    const s: Sent = {
      url: typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
      method: init?.method ?? "GET",
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
      signal: init?.signal,
    };
    sent.push(s);
    return respond(sent.length, s);
  };
  return { sent, fetch };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const message = (content: unknown[], extra: Record<string, unknown> = {}) =>
  json(200, { id: "msg_1", type: "message", role: "assistant", model: "corp/Fast-Alias@2", content, stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, ...extra });
const text = (t: string, extra: Record<string, unknown> = {}) => message([{ type: "text", text: t }], extra);

const request = (extra: Partial<AiCallRequest> = {}): AiCallRequest => ({ systemPrompt: SYSTEM, content: CONTENT, outputSchema: SCHEMA, credential: CRED, ...extra });
const provider = (fetch: FetchLike, extra: AnthropicApiProviderOptions = {}) => new AnthropicApiProvider({ fetch, ...extra });

async function failureOf(p: Promise<unknown>): Promise<AiCallFailure> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(AiCallFailure);
    return e as AiCallFailure;
  }
  throw new Error("call không ném lỗi");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("AnthropicApiProvider: lần gọi structured (AC-1)", () => {
  it("một POST tới <baseUrl>/v1/messages với body đúng, trả { output, model }", async () => {
    const r = recorder(() => text('{"segments":[]}'));
    const p = provider(r.fetch, { maxOutputTokens: 4096 });
    expect(p.id).toBe("anthropic-api");
    const result = await p.call(request());
    expect(r.sent).toHaveLength(1);
    expect(r.sent[0]?.method).toBe("POST");
    expect(r.sent[0]?.url).toBe("https://litellm.corp-test.local/gw/v1/messages");
    expect(r.sent[0]?.body).toEqual({
      model: CRED.model,
      max_tokens: 4096,
      system: SYSTEM,
      messages: [{ role: "user", content: CONTENT }],
      output_config: { format: { type: "json_schema", schema: SCHEMA } },
    });
    expect(result).toEqual({ output: { segments: [] }, model: "corp/Fast-Alias@2" });
  });

  it("max_tokens mặc định 16 384", async () => {
    const r = recorder(() => text('{"segments":[]}'));
    await provider(r.fetch).call(request());
    expect(r.sent[0]?.body["max_tokens"]).toBe(16_384);
  });
});

describe("AnthropicApiProvider: credential theo lần gọi (AC-2)", () => {
  it("header theo kiểu, origin theo base URL, không đọc env, không lẫn credential giữa hai lần gọi", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-env-APIKEY");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "sk-env-AUTHTOKEN");
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://env-base.corp-test.local");
    vi.stubEnv("ANTHROPIC_CUSTOM_HEADERS", "x-env-header: env-value\nx-api-key: sk-env-CUSTOM");
    const r = recorder(() => text('{"segments":[]}'));
    const p = provider(r.fetch);
    await p.call(request());
    await p.call(request({ credential: CRED2 }));
    const [one, two] = r.sent as [Sent, Sent];
    expect(one.headers.get("authorization")).toBe(`Bearer ${CRED.token}`);
    expect(one.headers.has("x-api-key")).toBe(false);
    expect(new URL(one.url).origin).toBe(new URL(CRED.baseUrl).origin);
    expect(two.headers.get("x-api-key")).toBe(CRED2.token);
    expect(two.headers.has("authorization")).toBe(false);
    expect(new URL(two.url).origin).toBe(new URL(CRED2.baseUrl).origin);
    expect(two.body["model"]).toBe(CRED2.model);
    for (const s of r.sent) {
      const dump = `${s.url} ${JSON.stringify([...s.headers])} ${JSON.stringify(s.body)}`;
      expect(dump).not.toMatch(/sk-env-|env-base|x-env-header|env-value/);
    }
    expect(`${two.url} ${JSON.stringify([...two.headers])} ${JSON.stringify(two.body)}`).not.toContain(CRED.token);
  });
});

describe("AnthropicApiProvider: credential thiếu hoặc sai (AC-3)", () => {
  const cases: Array<[string, AiCredential | undefined]> = [
    ["không có credential", undefined],
    ["token rỗng", { ...CRED, token: "" }],
    ["token chỉ khoảng trắng", { ...CRED, token: "  " }],
    ["không có baseUrl", { token: CRED.token, model: CRED.model }],
    ["baseUrl http", { ...CRED, baseUrl: "http://litellm.corp-test.local" }],
    ["baseUrl có user/pass", { ...CRED, baseUrl: "https://u:p@litellm.corp-test.local" }],
    ["baseUrl không phải URL tuyệt đối", { ...CRED, baseUrl: "litellm.corp-test.local/gw" }],
    ["không có model", { token: CRED.token, baseUrl: CRED.baseUrl }],
    ["model rỗng", { ...CRED, model: "" }],
  ];

  it.each(cases)("%s → credential_unsupported, fetch 0 lần, SDK không nạp", async (_name, credential) => {
    const r = recorder(() => text('{"segments":[]}'));
    const loadSdk = vi.fn(() => import("@anthropic-ai/sdk"));
    const { credential: _drop, ...base } = request();
    const failure = await failureOf(provider(r.fetch, { loadSdk }).call(credential ? { ...base, credential } : base));
    expect(failure.reason).toBe("credential_unsupported");
    expect(failure.message).toBe("anthropic-api cần credential gồm token, baseUrl https và model");
    expect(r.sent).toHaveLength(0);
    expect(loadSdk).not.toHaveBeenCalled();
  });
});

describe("AnthropicApiProvider: output của model (AC-6)", () => {
  const ok = async (res: () => Response) => provider(recorder(res).fetch).call(request());
  const bad = async (res: () => Response) => failureOf(provider(recorder(res).fetch).call(request()));

  it("JSON nguyên văn có khoảng trắng hai đầu", async () => {
    expect((await ok(() => text('\n  {"a":1}  \n'))).output).toEqual({ a: 1 });
  });

  it("nối nhiều block text", async () => {
    expect((await ok(() => message([{ type: "text", text: '{"a":' }, { type: "text", text: "1}" }]))).output).toEqual({ a: 1 });
  });

  it("JSON trong một code fence ```json hoặc ```", async () => {
    expect((await ok(() => text('```json\n{"a":1}\n```'))).output).toEqual({ a: 1 });
    expect((await ok(() => text('```\n{"a":2}\n```'))).output).toEqual({ a: 2 });
  });

  it("văn xuôi → bad_output json=not_json", async () => {
    const f = await bad(() => text("Xin chào"));
    expect(f.reason).toBe("bad_output");
    expect(f.diagnostic).toContain("json=not_json");
  });

  it("không có block text → bad_output", async () => {
    expect((await bad(() => message([{ type: "thinking", thinking: "x" }]))).reason).toBe("bad_output");
    expect((await bad(() => message([]))).reason).toBe("bad_output");
  });

  it("stop_reason max_tokens / refusal → bad_output kèm stop", async () => {
    const cut = await bad(() => text('{"segments":[', { stop_reason: "max_tokens" }));
    expect(cut.reason).toBe("bad_output");
    expect(cut.diagnostic).toContain("stop=max_tokens");
    const whole = await bad(() => text('{"segments":[]}', { stop_reason: "max_tokens" }));
    expect(whole.diagnostic).toContain("stop=max_tokens");
    const refusal = await bad(() => text('{"segments":[]}', { stop_reason: "refusal" }));
    expect(refusal.reason).toBe("bad_output");
    expect(refusal.diagnostic).toContain("stop=refusal");
  });

  it("body không phải Message → bad_output", async () => {
    expect((await bad(() => new Response("<html><body>LiteLLM</body></html>", { status: 200, headers: { "content-type": "text/html" } }))).reason).toBe("bad_output");
    expect((await bad(() => json(200, { type: "completion", content: [] }))).reason).toBe("bad_output");
    expect((await bad(() => json(200, { type: "message", content: "x" }))).reason).toBe("bad_output");
    expect((await bad(() => new Response("{not json", { status: 200, headers: { "content-type": "application/json" } }))).reason).toBe("bad_output");
  });
});

describe("AnthropicApiProvider: model trả về (AC-17)", () => {
  it.each([[""], [42], [null], ["x".repeat(201)], ["corp/\u0007alias"], ["corp/al\nias"]])("model gateway %j không hợp lệ → model của credential", async (model) => {
    const r = await provider(recorder(() => text('{"a":1}', { model })).fetch).call(request());
    expect(r.model).toBe(CRED.model);
  });

  it("model gateway hợp lệ → dùng model gateway", async () => {
    const r = await provider(recorder(() => text('{"a":1}', { model: "claude-sonnet-4-5" })).fetch).call(request());
    expect(r.model).toBe("claude-sonnet-4-5");
  });
});
