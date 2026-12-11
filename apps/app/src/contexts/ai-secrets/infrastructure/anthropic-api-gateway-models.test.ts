import { describe, expect, it } from "vitest";
import { runAiGatewayModelsContract, type GatewayContractScenario } from "../application/ai-gateway-models.contract.ts";
import type { AiAuthHeader } from "../domain/ai-key.ts";
import { AnthropicApiGatewayModels } from "./anthropic-api-gateway-models.ts";

type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

const TOKEN = "sk-test-0123456789abcdefWXYZ";
const URL_ = "https://litellm.corp-test.local";
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const netError = (code: string) => new TypeError("fetch failed litellm.corp-test.local", { cause: Object.assign(new Error(`${code} litellm.corp-test.local`), { code }) });

function responder(scenario: GatewayContractScenario): () => Response {
  if ("models" in scenario) return () => json(200, { object: "list", data: scenario.models.map((id) => ({ id, type: "model" })) });
  if ("status" in scenario) {
    const { status } = scenario;
    return status < 400 ? () => new Response(null, { status, headers: { location: "https://sso.example/login" } }) : () => json(status, { error: { type: "error", message: `fail ${TOKEN} ${URL_}` } });
  }
  if ("badResponse" in scenario) return () => json(200, { foo: 1 });
  const code = scenario.unreachable === "dns" ? "ENOTFOUND" : "SELF_SIGNED_CERT_IN_CHAIN";
  return () => {
    throw netError(code);
  };
}

function recording(respond: () => Response) {
  const sent: { url: string; method: string; headers: Headers; redirect: RequestRedirect | undefined }[] = [];
  const fetch: Fetch = async (input, init) => {
    sent.push({ url: String(input), method: init?.method ?? "GET", headers: new Headers(init?.headers), redirect: init?.redirect });
    return respond();
  };
  const lastAuthHeader = (): AiAuthHeader | null => {
    const h = sent.at(-1)?.headers;
    if (!h) return null;
    return h.has("x-api-key") ? "x-api-key" : h.has("authorization") ? "bearer" : null;
  };
  return { sent, fetch, lastAuthHeader };
}

runAiGatewayModelsContract("AnthropicApiGatewayModels (fetch tiêm)", {
  create: (scenario) => {
    const r = recording(responder(scenario));
    return { gateway: new AnthropicApiGatewayModels({ fetch: r.fetch }), calls: () => r.sent.length, lastAuthHeader: r.lastAuthHeader };
  },
});

describe("068 AC-17 AnthropicApiGatewayModels", () => {
  const target = (authHeader: AiAuthHeader) => ({ baseUrl: URL_, token: TOKEN, authHeader });
  const opts = { timeoutMs: 15_000 };

  it("đúng một GET tới <base>/v1/models, redirect manual, chỉ header được phép", async () => {
    const r = recording(responder({ models: ["a"] }));
    await new AnthropicApiGatewayModels({ fetch: r.fetch }).list(target("bearer"), opts);
    expect(r.sent).toHaveLength(1);
    const req = r.sent[0]!;
    const u = new URL(req.url);
    expect(`${u.origin}${u.pathname}`).toBe(`${URL_}/v1/models`);
    expect(req.method).toBe("GET");
    expect(req.redirect).toBe("manual");
    const allowed = /^(content-type|accept|accept-encoding|anthropic-version|anthropic-beta|user-agent|content-length|x-stainless-[a-z0-9-]+|authorization|x-api-key)$/;
    expect([...req.headers.keys()].filter((h) => !allowed.test(h))).toEqual([]);
  });

  it("bearer → Authorization: Bearer, không x-api-key; x-api-key → x-api-key, không Authorization", async () => {
    const b = recording(responder({ models: [] }));
    await new AnthropicApiGatewayModels({ fetch: b.fetch }).list(target("bearer"), opts);
    expect(b.sent[0]!.headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(b.sent[0]!.headers.has("x-api-key")).toBe(false);
    const x = recording(responder({ models: [] }));
    await new AnthropicApiGatewayModels({ fetch: x.fetch }).list(target("x-api-key"), opts);
    expect(x.sent[0]!.headers.get("x-api-key")).toBe(TOKEN);
    expect(x.sent[0]!.headers.has("authorization")).toBe(false);
  });

  it("không retry: 503 → đúng 1 request; 302 → http 302; body không có data[] → bad_response; ENOTFOUND → unreachable/dns", async () => {
    const s503 = recording(responder({ status: 503 }));
    expect(await new AnthropicApiGatewayModels({ fetch: s503.fetch }).list(target("bearer"), opts)).toEqual({ kind: "http", status: 503 });
    expect(s503.sent).toHaveLength(1);
    const s302 = recording(responder({ status: 302 }));
    expect(await new AnthropicApiGatewayModels({ fetch: s302.fetch }).list(target("bearer"), opts)).toEqual({ kind: "http", status: 302 });
    expect(s302.sent).toHaveLength(1);
    expect(await new AnthropicApiGatewayModels({ fetch: async () => json(200, { object: "list" }) }).list(target("bearer"), opts)).toEqual({ kind: "bad_response" });
    expect(await new AnthropicApiGatewayModels({ fetch: recording(responder({ unreachable: "dns" })).fetch }).list(target("bearer"), opts)).toEqual({ kind: "unreachable", reason: "dns", cause: "ENOTFOUND" });
  });

  it("không đọc ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, ANTHROPIC_BASE_URL của process", async () => {
    const names = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL"] as const;
    const saved = names.map((n) => process.env[n]);
    process.env["ANTHROPIC_API_KEY"] = "env-api-key-LEAK";
    process.env["ANTHROPIC_AUTH_TOKEN"] = "env-auth-token-LEAK";
    process.env["ANTHROPIC_BASE_URL"] = "https://env-base.example";
    try {
      for (const kind of ["bearer", "x-api-key"] as const) {
        const r = recording(responder({ models: [] }));
        await new AnthropicApiGatewayModels({ fetch: r.fetch }).list(target(kind), opts);
        expect(new URL(r.sent[0]!.url).origin).toBe(URL_);
        expect(JSON.stringify([...r.sent[0]!.headers.entries()])).not.toMatch(/LEAK/);
      }
    } finally {
      names.forEach((n, i) => {
        const v = saved[i];
        if (v === undefined) delete process.env[n];
        else process.env[n] = v;
      });
    }
  });

  it("SDK không nạp được → unreachable/network", async () => {
    const g = new AnthropicApiGatewayModels({ fetch: async () => json(200, { data: [] }), loadSdk: () => Promise.reject(new Error("Cannot find package")) });
    expect(await g.list(target("bearer"), opts)).toEqual({ kind: "unreachable", reason: "network", cause: null });
  });

  it("072 D-7: unreachable mang cause = mã Node an toàn (không message, không host)", async () => {
    const tls = await new AnthropicApiGatewayModels({ fetch: recording(responder({ unreachable: "tls_untrusted" })).fetch }).list(target("bearer"), opts);
    expect(tls).toEqual({ kind: "unreachable", reason: "tls_untrusted", cause: "SELF_SIGNED_CERT_IN_CHAIN" });
    const odd = await new AnthropicApiGatewayModels({
      fetch: async () => {
        throw new TypeError("fetch failed", { cause: Object.assign(new Error("x litellm.corp-test.local"), { code: "weird code litellm.corp-test.local" }) });
      },
    }).list(target("bearer"), opts);
    expect(odd).toEqual({ kind: "unreachable", reason: "network", cause: "other" });
  });

  it("signal huỷ → không treo, unreachable", async () => {
    const ac = new AbortController();
    const g = new AnthropicApiGatewayModels({ fetch: (_i, init) => new Promise((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")))) });
    const p = g.list(target("bearer"), { timeoutMs: 15_000, signal: ac.signal });
    ac.abort();
    expect((await p).kind).toBe("unreachable");
  });
});
