import { describe, expect, it } from "vitest";
import { fetchGatewayModels, type FetchLike, type FetchResponseLike } from "./gateway-models.ts";

const BASE = "https://litellm.noibo.example";
const KEY = "sk-admin-SECRET-123";
const FAKE = "sdk-check-invalid-token";

const res = (status: number, body: unknown, headers: Record<string, string> = {}): FetchResponseLike => ({
  status,
  headers: { get: (n) => headers[n.toLowerCase()] ?? null },
  json: async () => {
    if (body === "BAD") throw new SyntaxError("x");
    return body;
  },
});
const MODELS = { data: [{ id: "claude-sonnet-4-5" }, { id: "anthropic/claude-haiku-4-5" }, { id: "gpt-x" }, { id: "noi-bo-alias" }] };

function fetcher(real: () => FetchResponseLike | Promise<FetchResponseLike>, fake: () => FetchResponseLike | Promise<FetchResponseLike> = () => res(401, {})) {
  const calls: Array<{ url: string; auth: string }> = [];
  const f: FetchLike = async (url, init) => {
    const auth = init.headers["Authorization"] ?? "";
    calls.push({ url, auth });
    return auth.endsWith(FAKE) ? fake() : real();
  };
  return { f, calls };
}

describe("064 AC-11 danh sách model của LiteLLM", () => {
  it("200: đếm, chỉ tên Claude, authEnforced=yes, phiên bản", async () => {
    const { f, calls } = fetcher(() => res(200, MODELS, { "x-litellm-version": "1.77.3" }));
    const r = await fetchGatewayModels({ fetch: f, baseUrl: `${BASE}/`, token: KEY, fakeToken: FAKE });
    expect(r).toEqual({ kind: "ok", status: 200, total: 4, claudeNames: ["anthropic/claude-haiku-4-5", "claude-sonnet-4-5"], other: 2, authEnforced: "yes", litellm: "1.77.3" });
    expect(calls.map((c) => c.url)).toEqual([`${BASE}/v1/models`, `${BASE}/v1/models`]);
    expect(calls[0]?.auth).toBe(`Bearer ${KEY}`);
    expect(JSON.stringify(r)).not.toMatch(/gpt-x|noi-bo/);
  });
  it("token giả nhận 200 → authEnforced=no; lỗi mạng ở lần thử giả → unknown", async () => {
    expect(await fetchGatewayModels({ fetch: fetcher(() => res(200, MODELS), () => res(200, MODELS)).f, baseUrl: BASE, token: KEY, fakeToken: FAKE })).toMatchObject({ authEnforced: "no" });
    expect(await fetchGatewayModels({ fetch: fetcher(() => res(200, MODELS), () => Promise.reject(new Error("x"))).f, baseUrl: BASE, token: KEY, fakeToken: FAKE })).toMatchObject({ authEnforced: "unknown" });
  });
  it("header phiên bản vắng hoặc không khớp semver → unknown", async () => {
    for (const h of [{}, { "x-litellm-version": "https://litellm.noibo.example" }]) {
      expect(await fetchGatewayModels({ fetch: fetcher(() => res(200, MODELS, h)).f, baseUrl: BASE, token: KEY, fakeToken: FAKE })).toMatchObject({ litellm: "unknown" });
    }
  });
  it("lỗi mạng/TLS → network; HTTP khác 2xx → http_<status> (kể cả 3xx); JSON sai → bad_output; không in body", async () => {
    const run = (real: () => FetchResponseLike | Promise<FetchResponseLike>) => fetchGatewayModels({ fetch: fetcher(real).f, baseUrl: BASE, token: KEY, fakeToken: FAKE });
    expect(await run(() => Promise.reject(new Error(`TLS ${KEY} ${BASE}`)))).toEqual({ kind: "warn", code: "network" });
    expect(await run(() => res(503, { error: KEY }))).toEqual({ kind: "warn", code: "http_503" });
    expect(await run(() => res(302, {}))).toEqual({ kind: "warn", code: "http_302" });
    expect(await run(() => res(200, "BAD"))).toEqual({ kind: "warn", code: "bad_output" });
    expect(await run(() => res(200, { data: "x" }))).toEqual({ kind: "warn", code: "bad_output" });
    expect(await run(() => res(200, { data: [{ id: 5 }] }))).toEqual({ kind: "warn", code: "bad_output" });
    expect(await run(() => res(200, null))).toEqual({ kind: "warn", code: "bad_output" });
  });
});
