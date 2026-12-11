import { afterEach, describe, expect, it, vi } from "vitest";
import { createLiteLlmProbeClient, type FetchLike } from "./litellm-probe-client.ts";

const BASE = "https://litellm.noibo.example/proxy";
const KEY = "sk-admin-SECRET-123";

interface Seen {
  url: string;
  method: string;
  headers: Headers;
  body: string | null;
}

function recorder(respond: (n: number) => Response | Error): { fetch: FetchLike; seen: Seen[] } {
  const seen: Seen[] = [];
  const fetch: FetchLike = async (input, init) => {
    seen.push({
      url: typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
      method: init?.method ?? "GET",
      headers: new Headers(init?.headers),
      body: typeof init?.body === "string" ? init.body : null,
    });
    const r = respond(seen.length);
    if (r instanceof Error) throw r;
    return r;
  };
  return { fetch, seen };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

afterEach(() => vi.unstubAllEnvs());

describe("createLiteLlmProbeClient (AC-4)", () => {
  async function leakyEnv() {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-leak-api");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "sk-leak-auth");
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://other.example");
    vi.stubEnv("ANTHROPIC_CUSTOM_HEADERS", "X-Leak: abc\nauthorization: Bearer sk-leak-hdr");
    vi.stubEnv("ANTHROPIC_LOG", "debug");
  }

  it("bearer: đúng Authorization Bearer, không x-api-key, URL = base + /v1/models, không lấy gì từ env", async () => {
    await leakyEnv();
    const out = vi.spyOn(process.stdout, "write");
    const err = vi.spyOn(process.stderr, "write");
    const { fetch, seen } = recorder(() => json(200, { data: [] }));
    const client = await createLiteLlmProbeClient({ baseUrl: BASE, token: KEY, authHeader: "bearer", timeoutMs: 5000, fetch });
    await client.models.list();
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url.startsWith(`${BASE}/v1/models`)).toBe(true);
    expect(seen[0]?.headers.get("authorization")).toBe(`Bearer ${KEY}`);
    expect(seen[0]?.headers.has("x-api-key")).toBe(false);
    expect(seen[0]?.headers.has("x-leak")).toBe(false);
    expect(seen[0]?.headers.get("anthropic-version")).toBe("2026-10-21");
    expect(JSON.stringify([...seen[0]!.headers])).not.toMatch(/sk-leak|other\.example/);
    expect(out).not.toHaveBeenCalled();
    expect(err).not.toHaveBeenCalled();
    out.mockRestore();
    err.mockRestore();
  });

  it("x-api-key: đúng x-api-key, không Authorization, kể cả khi env cố đặt authorization", async () => {
    await leakyEnv();
    const { fetch, seen } = recorder(() => json(200, { data: [] }));
    const client = await createLiteLlmProbeClient({ baseUrl: BASE, token: KEY, authHeader: "x-api-key", timeoutMs: 5000, fetch });
    await client.models.list();
    expect(seen[0]?.headers.get("x-api-key")).toBe(KEY);
    expect(seen[0]?.headers.has("authorization")).toBe(false);
    expect(seen[0]?.headers.has("x-leak")).toBe(false);
  });

  it("không retry: 500 hoặc lỗi mạng chỉ một request", async () => {
    const a = recorder(() => json(500, { error: { type: "api_error", message: "x" } }));
    const c1 = await createLiteLlmProbeClient({ baseUrl: BASE, token: KEY, authHeader: "bearer", timeoutMs: 5000, fetch: a.fetch });
    await expect(c1.models.list()).rejects.toMatchObject({ status: 500 });
    expect(a.seen).toHaveLength(1);
    const b = recorder(() => new TypeError("fetch failed", { cause: Object.assign(new Error("x"), { code: "ECONNRESET" }) }));
    const c2 = await createLiteLlmProbeClient({ baseUrl: BASE, token: KEY, authHeader: "bearer", timeoutMs: 5000, fetch: b.fetch });
    await expect(c2.models.list()).rejects.toBeInstanceOf(Error);
    expect(b.seen).toHaveLength(1);
  });

  it("302 không theo Location: một request, lỗi mang status 302", async () => {
    const r = recorder(() => new Response(null, { status: 302, headers: { location: "https://evil.example/x" } }));
    const client = await createLiteLlmProbeClient({ baseUrl: BASE, token: KEY, authHeader: "bearer", timeoutMs: 5000, fetch: r.fetch });
    await expect(client.models.list()).rejects.toMatchObject({ status: 302 });
    expect(r.seen).toHaveLength(1);
  });

  it("request tới origin khác bị chặn trước khi gửi", async () => {
    const r = recorder(() => json(200, {}));
    const { guardedFetch } = await import("./litellm-probe-client.ts");
    const f = guardedFetch(r.fetch, { baseUrl: BASE, token: KEY, authHeader: "bearer" });
    await expect(f("https://other.example/v1/models", {})).rejects.toThrow("origin_blocked");
    expect(r.seen).toHaveLength(0);
  });

  it("loader SDK ném lỗi thì createLiteLlmProbeClient ném", async () => {
    await expect(createLiteLlmProbeClient({ baseUrl: BASE, token: KEY, authHeader: "bearer", timeoutMs: 5000, loadSdk: () => Promise.reject(new Error("nope")) })).rejects.toThrow();
  });
});
