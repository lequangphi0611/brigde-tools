import { afterEach, describe, expect, it, vi } from "vitest";
import { AiCallFailure } from "../../application/ai-call-failure.ts";
import { runAiProviderContract, type AiContractScenario, type AiContractSubject } from "../../application/ai-provider.contract.ts";
import type { AiCallRequest, AiCredential } from "../../application/ai-provider.port.ts";
import { AnthropicApiProvider, type AnthropicApiProviderOptions } from "./anthropic-api-provider.ts";
import { ALLOWED_HEADERS, type FetchLike } from "./litellm-probe-client.ts";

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
    expect(result).toEqual({ output: { segments: [] }, model: "corp/Fast-Alias@2", usage: { inputTokens: 1, outputTokens: 1 } });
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
    ["baseUrl có query", { ...CRED, baseUrl: "https://litellm.corp-test.local/gw?key=x" }],
    ["baseUrl có hash", { ...CRED, baseUrl: "https://litellm.corp-test.local/gw#frag" }],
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

  it("121 AC-5: outputLimitReached chỉ khi stop=max_tokens (cả hai mode)", async () => {
    const cut = await bad(() => text('{"segments":[', { stop_reason: "max_tokens" }));
    expect(cut.outputLimitReached).toBe(true);
    expect(cut.reason).toBe("bad_output");
    const noText = await bad(() => message([], { stop_reason: "max_tokens" }));
    expect(noText.outputLimitReached).toBe(true);
    expect((await bad(() => text('{"segments":[]}', { stop_reason: "refusal" }))).outputLimitReached).toBe(false);
    expect((await bad(() => text("not json"))).outputLimitReached).toBe(false);
    const r = recorder((n) => (n === 1 ? json(400, { type: "error", error: { type: "invalid_request_error", message: "x" } }) : text("{", { stop_reason: "max_tokens" })));
    const f = await failureOf(provider(r.fetch).call(request()));
    expect(f.outputLimitReached).toBe(true);
    expect(f.diagnostic).toContain("mode=prompt");
    const http = await failureOf(provider(recorder(() => json(500, {})).fetch).call(request()));
    expect(http.outputLimitReached).toBe(false);
  });

  it("121 AC-8: usage.output_tokens hợp lệ vào kết quả, không hợp lệ thì vắng", async () => {
    const ok = await provider(recorder(() => text('{"segments":[]}', { usage: { output_tokens: 27311 } })).fetch).call(request());
    expect(ok.usage).toEqual({ outputTokens: 27311 });
    for (const usage of [undefined, {}, { output_tokens: -1 }, { output_tokens: 1.5 }, { output_tokens: "5" }, null]) {
      const r = await provider(recorder(() => text('{"segments":[]}', { usage })).fetch).call(request());
      expect(r.usage).toBeUndefined();
    }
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

/** fetch giả treo tới khi signal của nó bị huỷ, rồi ném lỗi abort như `fetch` thật. */
function hangingFetch() {
  const signals: AbortSignal[] = [];
  let calls = 0;
  const fetch: FetchLike = (_input, init) => {
    calls++;
    return new Promise<Response>((_resolve, reject) => {
      const s = init?.signal;
      if (s) signals.push(s);
      const onAbort = () => reject(s?.reason instanceof Error ? s.reason : new DOMException("This operation was aborted", "AbortError"));
      if (s?.aborted) onAbort();
      else s?.addEventListener("abort", onAbort, { once: true });
    });
  };
  return { fetch, signals, calls: () => calls };
}

/** Lỗi như undici ném khi kết nối quá ~10 s (hay gặp qua proxy); message có host. */
const connectTimeoutError = (extra = "") =>
  Object.assign(new Error(`Connect Timeout Error (attempted address: litellm.corp-test.local:443, timeout: 10000ms) ${extra}`), { name: "ConnectTimeoutError", code: "UND_ERR_CONNECT_TIMEOUT" });

const errorBody = (type: string, extra = "") =>
  ({ type: "error", error: { type, message: `key ${CRED.token} at ${CRED.baseUrl} host litellm.corp-test.local model ${CRED.model} ${extra}` } }) as const;

describe("AnthropicApiProvider: lỗi HTTP có kiểu (AC-7)", () => {
  const cases: Array<[number, string, string]> = [
    [401, "authentication_error", "key_rejected"],
    [403, "permission_error", "access_denied"],
    [429, "rate_limit_error", "rate_limited"],
    [402, "billing_error", "rate_limited"],
    [404, "not_found_error", "process_failed"],
    [500, "api_error", "process_failed"],
  ];

  it.each(cases)("%i → %s/%s, đúng 1 request", async (status, type, reason) => {
    const r = recorder(() => json(status, errorBody(type)));
    const f = await failureOf(provider(r.fetch).call(request()));
    expect(f.reason).toBe(reason);
    expect(f.diagnostic).toContain(`status=${status}`);
    expect(f.diagnostic).toContain(`type=${type}`);
    expect(r.sent).toHaveLength(1);
  });

  it("302 (không theo redirect) → process_failed, đúng 1 request", async () => {
    const r = recorder(() => new Response(null, { status: 302, headers: { location: "https://elsewhere.corp-test.local/login" } }));
    const f = await failureOf(provider(r.fetch).call(request()));
    expect(f.reason).toBe("process_failed");
    expect(f.diagnostic).toContain("status=302");
    expect(r.sent).toHaveLength(1);
  });

  it("type lạ được lọc thành other; code đã lọc", async () => {
    const r = recorder(() => json(500, { type: "error", error: { type: `weird ${CRED.token}`, message: "x", details: { error_code: "upstream_down" } } }));
    const f = await failureOf(provider(r.fetch).call(request()));
    expect(f.diagnostic).toContain("type=other");
    expect(f.diagnostic).toContain("code=upstream_down");
  });

  it("dấu hiệu hết hạn mức ở status bất kỳ → rate_limited", async () => {
    const r = recorder(() => json(400, errorBody("budget_exceeded")));
    const f = await failureOf(provider(r.fetch).call(request()));
    expect(f.reason).toBe("rate_limited");
    expect(f.diagnostic).toContain("type=budget_exceeded");
  });
});

describe("AnthropicApiProvider: không tới được LiteLLM (AC-8)", () => {
  it.each([
    ["ENOTFOUND", "dns"],
    ["SELF_SIGNED_CERT_IN_CHAIN", "tls_untrusted"],
    ["ECONNREFUSED", "refused"],
  ])("cause.code %s → unreachable network=%s", async (code, kind) => {
    let calls = 0;
    const fetch: FetchLike = async () => {
      calls++;
      throw new TypeError(`fetch failed ${CRED.baseUrl}`, { cause: Object.assign(new Error(`connect ${CRED.baseUrl}`), { code }) });
    };
    const f = await failureOf(provider(fetch).call(request()));
    expect(f.reason).toBe("unreachable");
    expect(f.diagnostic).toContain(`network=${kind}`);
    expect(f.diagnostic).toContain(`cause=${code}`);
    expect(calls).toBe(1);
  });
});

describe("AnthropicApiProvider: hết thời gian (AC-9)", () => {
  it("timeoutMs của request", async () => {
    const h = hangingFetch();
    const t0 = Date.now();
    const f = await failureOf(provider(h.fetch).call(request({ timeoutMs: 300 })));
    expect(f.reason).toBe("timeout");
    expect(f.diagnostic).toBe("ms=300");
    expect(Date.now() - t0).toBeLessThan(1300);
  });

  it("defaultTimeoutMs của constructor khi request không có timeoutMs", async () => {
    const h = hangingFetch();
    const t0 = Date.now();
    const f = await failureOf(provider(h.fetch, { defaultTimeoutMs: 300 }).call(request()));
    expect(f.reason).toBe("timeout");
    expect(Date.now() - t0).toBeLessThan(1300);
  });

  it("header về ngay nhưng body treo → vẫn timeout (hạn toàn lần gọi)", async () => {
    const fetch: FetchLike = async () => new Response(new ReadableStream({ start() {} }), { status: 200, headers: { "content-type": "application/json" } });
    const t0 = Date.now();
    const f = await failureOf(provider(fetch).call(request({ timeoutMs: 300 })));
    expect(f.reason).toBe("timeout");
    expect(Date.now() - t0).toBeLessThan(1300);
  });

  it("timeout kết nối của undici (UND_ERR_CONNECT_TIMEOUT) khi hạn của provider chưa nổ → timeout network=timeout cause=<code>", async () => {
    let calls = 0;
    const fetch: FetchLike = async () => {
      calls++;
      throw new TypeError("fetch failed", { cause: connectTimeoutError() });
    };
    const f = await failureOf(provider(fetch).call(request({ timeoutMs: 60_000 })));
    expect(f.reason).toBe("timeout");
    expect(f.diagnostic).toBe("network=timeout cause=UND_ERR_CONNECT_TIMEOUT");
    expect(calls).toBe(1);
  });

  const spySdk = (seen: Array<{ timeout?: unknown; maxRetries?: unknown } | undefined>) => async () => {
    const sdk = await import("@anthropic-ai/sdk");
    class SpyClient extends sdk.Anthropic {
      constructor(...args: ConstructorParameters<typeof sdk.Anthropic>) {
        super(...args);
        const create = this.messages.create.bind(this.messages) as (b: unknown, o?: unknown) => unknown;
        (this.messages as unknown as { create: (b: unknown, o?: { timeout?: unknown; maxRetries?: unknown }) => unknown }).create = (b, o) => {
          seen.push(o);
          return create(b, o);
        };
      }
    }
    return { ...sdk, Anthropic: SpyClient } as typeof sdk;
  };

  it("cả hai request khi lùi sang JSON qua prompt đều mang timeout tường minh và maxRetries 0", async () => {
    const seen: Array<{ timeout?: unknown; maxRetries?: unknown } | undefined> = [];
    const r = recorder((_n, s) => ("output_config" in s.body ? json(400, errorBody("invalid_request_error")) : text('{"a":1}')));
    await provider(r.fetch, { loadSdk: spySdk(seen), defaultTimeoutMs: 5_000 }).call(request());
    expect(r.sent).toHaveLength(2);
    expect(seen).toHaveLength(2);
    for (const o of seen) {
      expect(typeof o?.timeout).toBe("number");
      expect(o?.timeout as number).toBeGreaterThan(0);
      expect(o?.timeout as number).toBeLessThanOrEqual(5_000);
      expect(o?.maxRetries).toBe(0);
    }
  });

  it("mọi request mang timeout tường minh (max_tokens lớn không làm SDK đòi streaming)", async () => {
    const seen: Array<{ timeout?: unknown; maxRetries?: unknown } | undefined> = [];
    const loadSdk = async () => {
      const sdk = await import("@anthropic-ai/sdk");
      class SpyClient extends sdk.Anthropic {
        constructor(...args: ConstructorParameters<typeof sdk.Anthropic>) {
          super(...args);
          const create = this.messages.create.bind(this.messages) as (b: unknown, o?: unknown) => unknown;
          (this.messages as unknown as { create: (b: unknown, o?: { timeout?: unknown; maxRetries?: unknown }) => unknown }).create = (b, o) => {
            seen.push(o);
            return create(b, o);
          };
        }
      }
      return { ...sdk, Anthropic: SpyClient } as typeof sdk;
    };
    const r = recorder(() => text('{"a":1}'));
    await provider(r.fetch, { loadSdk, maxOutputTokens: 64_000, defaultTimeoutMs: 5_000 }).call(request());
    expect(seen).toHaveLength(1);
    expect(typeof seen[0]?.timeout).toBe("number");
    expect(seen[0]?.timeout as number).toBeGreaterThan(0);
    expect(seen[0]?.timeout as number).toBeLessThanOrEqual(5_000);
    expect(seen[0]?.maxRetries).toBe(0);
  });
});

describe("AnthropicApiProvider: huỷ (AC-10)", () => {
  it("signal đã huỷ trước khi gọi → aborted, fetch 0 lần, SDK không nạp", async () => {
    const r = recorder(() => text('{"a":1}'));
    const loadSdk = vi.fn(() => import("@anthropic-ai/sdk"));
    const ac = new AbortController();
    ac.abort();
    const f = await failureOf(provider(r.fetch, { loadSdk }).call(request(), { signal: ac.signal }));
    expect(f.reason).toBe("aborted");
    expect(f.diagnostic).toBe("");
    expect(r.sent).toHaveLength(0);
    expect(loadSdk).not.toHaveBeenCalled();
  });

  it("huỷ trong lúc đang nạp SDK → aborted ngay, fetch 0 lần", async () => {
    const r = recorder(() => text('{"a":1}'));
    let loading = false;
    const loadSdk = () => {
      loading = true;
      return new Promise<never>(() => {});
    };
    const ac = new AbortController();
    const pending = failureOf(provider(r.fetch, { loadSdk }).call(request(), { signal: ac.signal }));
    for (let i = 0; i < 100 && !loading; i++) await new Promise((res) => setTimeout(res, 10));
    expect(loading).toBe(true);
    const t0 = Date.now();
    ac.abort();
    const f = await pending;
    expect(f.reason).toBe("aborted");
    expect(f.diagnostic).toBe("");
    expect(Date.now() - t0).toBeLessThan(500);
    expect(r.sent).toHaveLength(0);
  });

  it("huỷ sau khi fetch bắt đầu → aborted trong 2 giây, signal của fetch đã huỷ", async () => {
    const h = hangingFetch();
    const ac = new AbortController();
    const pending = failureOf(provider(h.fetch).call(request(), { signal: ac.signal }));
    for (let i = 0; i < 100 && h.calls() === 0; i++) await new Promise((r) => setTimeout(r, 10));
    expect(h.calls()).toBe(1);
    const t0 = Date.now();
    ac.abort();
    const f = await pending;
    expect(f.reason).toBe("aborted");
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(h.signals[0]?.aborted).toBe(true);
  });

  it("huỷ khi body đang treo → aborted", async () => {
    const fetch: FetchLike = async () => new Response(new ReadableStream({ start() {} }), { status: 200, headers: { "content-type": "application/json" } });
    const ac = new AbortController();
    const pending = failureOf(provider(fetch).call(request(), { signal: ac.signal }));
    setTimeout(() => ac.abort(), 50);
    expect((await pending).reason).toBe("aborted");
  });
});

describe("AnthropicApiProvider: nạp SDK", () => {
  it("loader ném đồng bộ → AiCallFailure process_failed sdk_missing; lần sau nạp lại", async () => {
    const r = recorder(() => text('{"a":1}'));
    let n = 0;
    const loadSdk = (): Promise<typeof import("@anthropic-ai/sdk")> => {
      n++;
      if (n === 1) throw new Error("cannot find module");
      return import("@anthropic-ai/sdk");
    };
    const p = provider(r.fetch, { loadSdk });
    const f = await failureOf(p.call(request()));
    expect(f.reason).toBe("process_failed");
    expect(f.diagnostic).toBe("sdk_missing");
    expect(r.sent).toHaveLength(0);
    expect((await p.call(request())).output).toEqual({ a: 1 });
    expect(n).toBe(2);
  });
});

describe("AnthropicApiProvider: số giây phải chờ và token đầu vào (176 AC-6, AC-8)", () => {
  const refuse = (status: number, type: string, retryAfter?: string) => () =>
    new Response(JSON.stringify(errorBody(type)), { status, headers: { "content-type": "application/json", ...(retryAfter === undefined ? {} : { "retry-after": retryAfter }) } });

  it.each([
    [429, "rate_limit_error", "7", 7],
    [529, "overloaded_error", "12", 12],
    [503, "api_error", "0", 0],
    [429, "rate_limit_error", "1.5", 2],
    [429, "rate_limit_error", undefined, null],
    [429, "rate_limit_error", "Thu, 24 Dec 2026 13:00:00 GMT", null],
    [429, "rate_limit_error", "-5", null],
    [429, "billing_error", "7", null],
    [500, "api_error", "7", null],
    [401, "authentication_error", "7", null],
  ])("%i %s, Retry-After %s → %s; vẫn đúng 1 request", async (status, type, retryAfter, expected) => {
    const r = recorder(refuse(status, type, retryAfter));
    expect((await failureOf(provider(r.fetch).call(request()))).retryAfterSec).toBe(expected);
    expect(r.sent).toHaveLength(1);
  });

  it("inputTokens cộng cả phần đọc và ghi cache; không hợp lệ thì vắng", async () => {
    const usageOf = async (usage: unknown) => (await provider(recorder(() => text('{"a":1}', { usage })).fetch).call(request())).usage;
    expect(await usageOf({ input_tokens: 100, cache_read_input_tokens: 20, cache_creation_input_tokens: 3, output_tokens: 9 })).toEqual({ inputTokens: 123, outputTokens: 9 });
    expect(await usageOf({ input_tokens: 100, cache_read_input_tokens: null, output_tokens: 9 })).toEqual({ inputTokens: 100, outputTokens: 9 });
    expect(await usageOf({ input_tokens: "100", output_tokens: 9 })).toEqual({ outputTokens: 9 });
  });
});

describe("AnthropicApiProvider: không retry trong provider (AC-11)", () => {
  it.each([429, 500, 529])("%i → đúng 1 request", async (status) => {
    const r = recorder(() => json(status, errorBody(status === 429 ? "rate_limit_error" : status === 529 ? "overloaded_error" : "api_error")));
    await failureOf(provider(r.fetch).call(request()));
    expect(r.sent).toHaveLength(1);
  });

  it("ECONNRESET → đúng 1 request", async () => {
    let calls = 0;
    const fetch: FetchLike = async () => {
      calls++;
      throw new TypeError("fetch failed", { cause: Object.assign(new Error("socket"), { code: "ECONNRESET" }) });
    };
    const f = await failureOf(provider(fetch).call(request()));
    expect(f.reason).toBe("unreachable");
    expect(calls).toBe(1);
  });
});

const structured = (s: Sent) => "output_config" in s.body;

describe("AnthropicApiProvider: lùi sang JSON qua prompt (AC-4)", () => {
  it("400 ở lần structured → đúng một lần gọi không output_config, schema trong system", async () => {
    const r = recorder((_n, s) =>
      structured(s) ? json(400, { type: "error", error: { type: "invalid_request_error", message: "Unknown parameter: 'output_config'" } }) : text('```json\n{"segments":[]}\n```'),
    );
    const result = await provider(r.fetch).call(request());
    expect(r.sent).toHaveLength(2);
    const [one, two] = r.sent as [Sent, Sent];
    expect(structured(one)).toBe(true);
    expect(structured(two)).toBe(false);
    expect(Object.keys(two.body).sort()).toEqual(["max_tokens", "messages", "model", "system"]);
    const system = two.body["system"] as string;
    expect(system.startsWith(SYSTEM)).toBe(true);
    expect(system).toContain(JSON.stringify(SCHEMA));
    expect(system).not.toContain(CONTENT);
    expect(two.body["messages"]).toEqual(one.body["messages"]);
    expect(two.body["model"]).toBe(one.body["model"]);
    expect(two.body["max_tokens"]).toBe(one.body["max_tokens"]);
    expect(two.url).toBe(one.url);
    expect(result).toEqual({ output: { segments: [] }, model: "corp/Fast-Alias@2", usage: { inputTokens: 1, outputTokens: 1 } });
  });

  it("không nhớ đã lùi: lần gọi sau vẫn thử structured trước", async () => {
    const r = recorder((_n, s) => (structured(s) ? json(400, errorBody("invalid_request_error")) : text('{"a":1}')));
    const p = provider(r.fetch);
    await p.call(request());
    await p.call(request());
    expect(r.sent.map(structured)).toEqual([true, false, true, false]);
  });

  it("lỗi ở lần lùi ánh xạ như thường, mode=prompt", async () => {
    const r = recorder((_n, s) => (structured(s) ? json(400, errorBody("invalid_request_error")) : json(401, errorBody("authentication_error"))));
    const f = await failureOf(provider(r.fetch).call(request()));
    expect(f.reason).toBe("key_rejected");
    expect(f.diagnostic).toContain("mode=prompt");
    expect(r.sent).toHaveLength(2);
  });

  it("output hỏng ở lần lùi → bad_output mode=prompt", async () => {
    const r = recorder((_n, s) => (structured(s) ? json(400, errorBody("invalid_request_error")) : text("Xin chào")));
    const f = await failureOf(provider(r.fetch).call(request()));
    expect(f.reason).toBe("bad_output");
    expect(f.diagnostic).toContain("mode=prompt");
  });
});

describe("AnthropicApiProvider: lần lùi thất bại, hết budget không lùi (AC-5)", () => {
  it("400 cả hai lần → process_failed status=400 mode=prompt, đúng 2 request", async () => {
    const r = recorder(() => json(400, errorBody("invalid_request_error")));
    const f = await failureOf(provider(r.fetch).call(request()));
    expect(f.reason).toBe("process_failed");
    expect(f.diagnostic).toContain("status=400");
    expect(f.diagnostic).toContain("mode=prompt");
    expect(r.sent).toHaveLength(2);
  });

  it("400 budget_exceeded ở lần structured → rate_limited, đúng 1 request", async () => {
    const r = recorder(() => json(400, errorBody("budget_exceeded")));
    const f = await failureOf(provider(r.fetch).call(request()));
    expect(f.reason).toBe("rate_limited");
    expect(r.sent).toHaveLength(1);
  });

  it("400 billing_error ở lần structured → rate_limited, đúng 1 request", async () => {
    const r = recorder(() => json(400, errorBody("billing_error")));
    expect((await failureOf(provider(r.fetch).call(request()))).reason).toBe("rate_limited");
    expect(r.sent).toHaveLength(1);
  });

  it("lỗi khác 400 ở lần structured không lùi", async () => {
    for (const status of [401, 403, 404, 422, 500]) {
      const r = recorder(() => json(status, errorBody("api_error")));
      await failureOf(provider(r.fetch).call(request()));
      expect(r.sent).toHaveLength(1);
    }
  });
});

describe("AnthropicApiProvider: huỷ và hạn trong lúc lùi (AC-9, AC-10)", () => {
  function fallbackHang() {
    const h = hangingFetch();
    let n = 0;
    const fetch: FetchLike = async (input, init) => {
      n++;
      if (n === 1) return json(400, errorBody("invalid_request_error"));
      return h.fetch(input, init);
    };
    return { fetch, count: () => n };
  }

  it("huỷ trong lúc lùi → aborted", async () => {
    const f = fallbackHang();
    const ac = new AbortController();
    const pending = failureOf(provider(f.fetch).call(request(), { signal: ac.signal }));
    for (let i = 0; i < 100 && f.count() < 2; i++) await new Promise((r) => setTimeout(r, 10));
    expect(f.count()).toBe(2);
    ac.abort();
    expect((await pending).reason).toBe("aborted");
  });

  it("lần lùi dùng chung hạn toàn lần gọi → timeout", async () => {
    const f = fallbackHang();
    const t0 = Date.now();
    const failure = await failureOf(provider(f.fetch).call(request({ timeoutMs: 300 })));
    expect(failure.reason).toBe("timeout");
    expect(Date.now() - t0).toBeLessThan(1300);
    expect(f.count()).toBe(2);
  });
});

describe("AnthropicApiProvider: T5 request body và header (AC-12)", () => {
  const FORBIDDEN = ["tools", "tool_choice", "stream", "thinking", "metadata", "mcp_servers"];

  it.each([["bearer"], ["x-api-key"]] as const)("structured và lùi, header %s: đúng tập khoá, header trong danh sách cho phép + đúng một header xác thực", async (authHeader) => {
    const r = recorder((_n, s) => (structured(s) ? json(400, errorBody("invalid_request_error")) : text('{"a":1}')));
    await provider(r.fetch).call(request({ credential: { ...CRED, authHeader } }));
    const [one, two] = r.sent as [Sent, Sent];
    expect(Object.keys(one.body).sort()).toEqual(["max_tokens", "messages", "model", "output_config", "system"]);
    expect(Object.keys(two.body).sort()).toEqual(["max_tokens", "messages", "model", "system"]);
    for (const s of r.sent) {
      for (const k of FORBIDDEN) expect(s.body).not.toHaveProperty(k);
      const names = [...s.headers.keys()];
      const auth = names.filter((n) => n === "authorization" || n === "x-api-key");
      expect(auth).toEqual([authHeader === "bearer" ? "authorization" : "x-api-key"]);
      expect(names.filter((n) => n !== auth[0] && !ALLOWED_HEADERS.test(n))).toEqual([]);
    }
  });
});

describe("AnthropicApiProvider: T5 bí mật và nội dung không lộ (AC-13)", () => {
  const SECRETS = [CRED.token, CRED.baseUrl, "litellm.corp-test.local", "/gw", CRED.model, CONTENT, SYSTEM, "バグ"];
  const leaky = `${CRED.token} ${CRED.baseUrl} ${CRED.model} ${CONTENT} ${SYSTEM}`;
  const leakyError = (status: number, type = "api_error") => json(status, { type: "error", error: { type, message: leaky, details: { error_code: leaky } } });
  const netError = (code: string): FetchLike => async () => {
    throw new TypeError(`fetch failed ${leaky}`, { cause: Object.assign(new Error(`connect ${leaky}`), { code }) });
  };

  type Scenario = [string, () => Promise<unknown>];
  const call = (fetch: FetchLike, extra: Partial<AiCallRequest> = {}, opts: AnthropicApiProviderOptions = {}) => provider(fetch, opts).call(request(extra));
  const scenarios: Scenario[] = [
    ["credential http", () => call(recorder(() => text("{}")).fetch, { credential: { ...CRED, baseUrl: CRED.baseUrl.replace("https", "http") } })],
    ["credential thiếu model", () => call(recorder(() => text("{}")).fetch, { credential: { token: CRED.token, baseUrl: CRED.baseUrl } })],
    ["credential baseUrl có user/pass", () => call(recorder(() => text("{}")).fetch, { credential: { ...CRED, baseUrl: `https://${CRED.token}:p@litellm.corp-test.local/gw` } })],
    ["credential baseUrl có query", () => call(recorder(() => text("{}")).fetch, { credential: { ...CRED, baseUrl: `${CRED.baseUrl}?key=${CRED.token}` } })],
    ["400 hai lần", () => call(recorder(() => leakyError(400, "invalid_request_error")).fetch)],
    ["400 budget", () => call(recorder(() => leakyError(400, "budget_exceeded")).fetch)],
    ...[401, 402, 403, 404, 429, 500, 529].map((st): Scenario => [`${st}`, () => call(recorder(() => leakyError(st)).fetch)]),
    ["302", () => call(recorder(() => new Response(leaky, { status: 302, headers: { location: `${CRED.baseUrl}/login` } })).fetch)],
    ["200 văn xuôi", () => call(recorder(() => text(leaky)).fetch)],
    ["200 cắt max_tokens", () => call(recorder(() => text(`{"x":"${CRED.token}"}`, { stop_reason: "max_tokens", model: CRED.model })).fetch)],
    ["200 không phải Message", () => call(recorder(() => new Response(`<html>${leaky}</html>`, { status: 200, headers: { "content-type": "text/html" } })).fetch)],
    ["200 stop_reason lạ chứa bí mật", () => call(recorder(() => text(leaky, { stop_reason: leaky })).fetch)],
    ...["ENOTFOUND", "SELF_SIGNED_CERT_IN_CHAIN", "ECONNREFUSED", "ECONNRESET", `X${CRED.token}`].map((c): Scenario => [`mạng ${c.slice(0, 12)}`, () => call(netError(c))]),
    ["timeout", () => call(hangingFetch().fetch, { timeoutMs: 100 })],
    [
      "timeout kết nối undici",
      () =>
        call(async () => {
          throw new TypeError(`fetch failed ${leaky}`, { cause: connectTimeoutError(leaky) });
        }),
    ],
    [
      "aborted",
      () => {
        const ac = new AbortController();
        setTimeout(() => ac.abort(new Error(leaky)), 30);
        return provider(hangingFetch().fetch).call(request(), { signal: ac.signal });
      },
    ],
    ["sdk thiếu", () => call(recorder(() => text("{}")).fetch, {}, { loadSdk: () => Promise.reject(new Error(`cannot find ${leaky}`)) })],
    [
      "sdk ném đồng bộ",
      () =>
        call(recorder(() => text("{}")).fetch, {}, {
          loadSdk: () => {
            throw new Error(`cannot find ${leaky}`);
          },
        }),
    ],
  ];

  it.each(scenarios)("%s: AiCallFailure không chứa bí mật, không cause, không console", async (_name, run) => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    let caught: unknown;
    try {
      await run();
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(AiCallFailure);
    const e = caught as AiCallFailure;
    for (const field of [e.message, e.diagnostic, String(e), JSON.stringify(e), e.stack ?? ""]) {
      for (const secret of SECRETS) expect(field).not.toContain(secret);
    }
    expect((e as Error & { cause?: unknown }).cause).toBeUndefined();
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

runAiProviderContract("AnthropicApiProvider + fetch giả", {
  create: (scenario: AiContractScenario): AiContractSubject => {
    let calls = 0;
    const hang = hangingFetch();
    const fetch: FetchLike = async (input, init) => {
      calls++;
      if (scenario === "ok") return text('{"translation":"ok"}');
      if (scenario === "garbage") return text("không phải JSON");
      if (scenario === "fail") return json(500, { type: "error", error: { type: "api_error", message: "upstream down" } });
      return hang.fetch(input, init);
    };
    return { provider: new AnthropicApiProvider({ fetch }), engineCalls: () => calls, credential: CRED, failDiagnostic: "status=500" };
  },
});
