import { describe, expect, it } from "vitest";
import type { FetchLike } from "./litellm-probe-client.ts";
import { PROBE_PROMPTS, PROBE_SCHEMA, probeLiteLlmMessages, probeLiteLlmModels, probeSdkVersion } from "./litellm-probe.ts";

const BASE = "https://litellm.noibo.example";
const KEY = "sk-admin-SECRET-123";
const target = (fetch: FetchLike, authHeader: "bearer" | "x-api-key" = "bearer") => ({ baseUrl: BASE, token: KEY, authHeader, timeoutMs: 5000, fetch });
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const message = (text: string, extra: Record<string, unknown> = {}) =>
  json(200, {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-sonnet-4-5",
    content: [{ type: "text", text }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 18, output_tokens: 2 },
    ...extra,
  });

describe("probeLiteLlmModels (AC-6)", () => {
  const list = (ids: string[], headers: Record<string, string> = { "x-litellm-version": "1.77.3" }) => json(200, { data: ids.map((id) => ({ id, type: "model" })) }, headers);

  it("đếm model, chỉ trả id Claude, đọc phiên bản LiteLLM", async () => {
    const r = await probeLiteLlmModels(target(async () => list(["claude-sonnet-4-5", "anthropic/claude-haiku-4-5", "gpt-x", "noi-bo-alias"])));
    expect(r).toMatchObject({
      outcome: "ok",
      status: 200,
      total: 4,
      claudeCount: 2,
      claudeIds: ["anthropic/claude-haiku-4-5", "claude-sonnet-4-5"],
      otherCount: 2,
      litellmVersion: "1.77.3",
    });
    expect(JSON.stringify(r)).not.toMatch(/gpt-x|noi-bo-alias/);
  });

  it("header phiên bản vắng hoặc không phải semver -> unknown", async () => {
    expect(await probeLiteLlmModels(target(async () => list(["claude-a"], {})))).toMatchObject({ litellmVersion: "unknown" });
    expect(await probeLiteLlmModels(target(async () => list(["claude-a"], { "x-litellm-version": "host.noibo.example" })))).toMatchObject({ litellmVersion: "unknown" });
  });

  it("body không có mảng data gồm id chuỗi -> http 200 bad_output", async () => {
    for (const body of [{ foo: 1 }, { data: "x" }, { data: [{ id: 5 }] }, { data: [{}] }]) {
      expect(await probeLiteLlmModels(target(async () => json(200, body)))).toMatchObject({ outcome: "http", status: 200, errorCode: "bad_output", type: null });
    }
  });

  it("401 body lỗi chứa key và host: chỉ trả status và type đã lọc", async () => {
    const r = await probeLiteLlmModels(target(async () => json(401, { error: { type: "authentication_error", message: `bad key ${KEY} at litellm.noibo.example` } }), "x-api-key"));
    expect(r).toMatchObject({ outcome: "http", status: 401, type: "authentication_error", errorCode: null });
    expect(JSON.stringify(r)).not.toMatch(/SECRET|noibo/);
  });

  it("lỗi mạng -> network kind/cause, không có message", async () => {
    const r = await probeLiteLlmModels(
      target(async () => {
        throw new TypeError("fetch failed litellm.noibo.example", { cause: Object.assign(new Error("host litellm.noibo.example"), { code: "SELF_SIGNED_CERT_IN_CHAIN" }) });
      }),
    );
    expect(r).toMatchObject({ outcome: "network", kind: "tls_untrusted", cause: "SELF_SIGNED_CERT_IN_CHAIN" });
    expect(JSON.stringify(r)).not.toMatch(/noibo/);
  });
});

describe("probeLiteLlmMessages", () => {
  function bodies() {
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    return {
      sent,
      wrap: (respond: (n: number) => Response): FetchLike => async (input, init) => {
        sent.push({ url: String(input), body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown> });
        return respond(sent.length);
      },
    };
  }

  it("AC-5: body cố định, không tools/tool_choice/thinking/stream, max_tokens <= 64", async () => {
    const { sent, wrap } = bodies();
    for (const mode of ["plain", "output_config", "prompt"] as const) {
      await probeLiteLlmMessages({ ...target(wrap(() => message("ok"))), model: "claude-sonnet-4-5", mode });
    }
    expect(sent.map((s) => s.url.endsWith("/v1/messages"))).toEqual([true, true, true]);
    for (const { body } of sent) {
      for (const k of ["tools", "tool_choice", "thinking"]) expect(body).not.toHaveProperty(k);
      expect(body["stream"]).not.toBe(true);
      expect(body["model"]).toBe("claude-sonnet-4-5");
      expect(body["max_tokens"] as number).toBeLessThanOrEqual(64);
    }
    expect(sent[0]?.body).toEqual({ model: "claude-sonnet-4-5", max_tokens: 16, messages: [{ role: "user", content: PROBE_PROMPTS.plain.user }] });
    expect(sent[1]?.body).toMatchObject({
      messages: [{ role: "user", content: PROBE_PROMPTS.structured.user }],
      output_config: { format: { type: "json_schema", schema: PROBE_SCHEMA } },
    });
    expect(sent[1]?.body).not.toHaveProperty("system");
    expect(sent[2]?.body).toMatchObject({ system: PROBE_PROMPTS.promptSystem });
    expect(sent[2]?.body).not.toHaveProperty("output_config");
    expect(sent[0]?.body).not.toHaveProperty("output_config");
  });

  it("AC-7: plain OK trả model/stop/tokens/blocks, không lộ nội dung", async () => {
    const r = await probeLiteLlmMessages({ ...target(async () => message("CONTENT-CANARY")), model: "claude-sonnet-4-5", mode: "plain" });
    expect(r).toMatchObject({ outcome: "ok", status: 200, model: "claude-sonnet-4-5", stopReason: "end_turn", inputTokens: 18, outputTokens: 2, textBlocks: 1 });
    expect(JSON.stringify(r)).not.toContain("CONTENT-CANARY");
  });

  it("AC-7: 401 -> http authentication_error; model trả về lạ -> custom", async () => {
    const r = await probeLiteLlmMessages({ ...target(async () => json(401, { error: { type: "authentication_error", message: KEY } }), "x-api-key"), model: "claude-a", mode: "plain" });
    expect(r).toMatchObject({ outcome: "http", status: 401, type: "authentication_error" });
    const r2 = await probeLiteLlmMessages({ ...target(async () => message("ok", { model: "noi-bo-alias" })), model: "claude-a", mode: "plain" });
    expect(r2).toMatchObject({ outcome: "ok", model: "custom" });
  });

  it("AC-8: json strict/fenced/not_json/mismatch", async () => {
    const run = (text: string, mode: "output_config" | "prompt" = "output_config") => probeLiteLlmMessages({ ...target(async () => message(text)), model: "claude-a", mode });
    expect(await run('{"answer":"ok"}')).toMatchObject({ outcome: "ok", json: "strict", schema: "ok" });
    expect(await run('  {"answer":"ok"}\n')).toMatchObject({ json: "strict", schema: "ok" });
    const nj = await run("xin chao");
    expect(nj).toMatchObject({ json: "not_json" });
    expect(nj).not.toHaveProperty("schema");
    expect(await run('{"answer":"x"}')).toMatchObject({ json: "strict", schema: "mismatch" });
    expect(await run('{"answer":"ok","extra":1}')).toMatchObject({ json: "strict", schema: "mismatch" });
    expect(await run('```json\n{"answer":"ok"}\n```', "prompt")).toMatchObject({ json: "fenced", schema: "ok" });
  });

  it("AC-8: output_config bị 400 -> http invalid_request_error", async () => {
    const r = await probeLiteLlmMessages({ ...target(async () => json(400, { error: { type: "invalid_request_error", message: "output_config unsupported" } })), model: "claude-a", mode: "output_config" });
    expect(r).toMatchObject({ outcome: "http", status: 400, type: "invalid_request_error" });
  });

  it("AC-8: stop_reason ngoài enum -> other; refusal và max_tokens giữ nguyên", async () => {
    const stop = async (s: string) => (await probeLiteLlmMessages({ ...target(async () => message("ok", { stop_reason: s })), model: "claude-a", mode: "plain" }));
    expect(await stop("weird_reason")).toMatchObject({ stopReason: "other" });
    expect(await stop("refusal")).toMatchObject({ stopReason: "refusal" });
    expect(await stop("max_tokens")).toMatchObject({ stopReason: "max_tokens" });
  });

  it("errorCode lạ -> other, hợp lệ -> giữ", async () => {
    const code = (c: string) =>
      probeLiteLlmMessages({ ...target(async () => json(429, { error: { type: "rate_limit_error", message: "m", details: { error_code: c } } })), model: "claude-a", mode: "plain" });
    expect(await code("budget_exceeded")).toMatchObject({ status: 429, errorCode: "budget_exceeded" });
    expect(await code(`Key ${KEY}`)).toMatchObject({ errorCode: "other" });
  });

  it("302 -> http status 302", async () => {
    const r = await probeLiteLlmMessages({ ...target(async () => new Response(null, { status: 302, headers: { location: "https://evil.example" } })), model: "claude-a", mode: "plain" });
    expect(r).toMatchObject({ outcome: "http", status: 302 });
  });

  it("lỗi mạng chỉ một request, hết giờ SDK -> timeout", async () => {
    let calls = 0;
    const r = await probeLiteLlmMessages({
      ...target(async () => {
        calls++;
        throw new TypeError("fetch failed", { cause: Object.assign(new Error("x"), { code: "ECONNRESET" }) });
      }),
      model: "claude-a",
      mode: "plain",
    });
    expect(r).toMatchObject({ outcome: "network", kind: "reset" });
    expect(calls).toBe(1);
    const slow = await probeLiteLlmMessages({ ...target((_i, init) => new Promise((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError"))))), timeoutMs: 20, model: "claude-a", mode: "plain" });
    expect(slow).toMatchObject({ outcome: "network", kind: "timeout" });
  });
});

describe("200 nhưng body không phải Message -> bad_output", () => {
  const bodies: [string, Response][] = [
    ["HTML", new Response("<html>SSO login</html>", { status: 200, headers: { "content-type": "text/html" } })],
    ["JSON null", new Response("null", { status: 200, headers: { "content-type": "application/json" } })],
    ["thiếu content", json(200, { type: "message", model: "claude-a" })],
    ["không type message", json(200, { content: [] })],
  ];
  for (const mode of ["plain", "output_config", "prompt"] as const) {
    it.each(bodies)(`${mode}: %s`, async (_n, res) => {
      const r = await probeLiteLlmMessages({ ...target(async () => res.clone()), model: "claude-a", mode });
      expect(r).toMatchObject({ outcome: "http", status: 200, type: null, errorCode: "bad_output" });
    });
  }
  it("content:[null] không ném, coi như 0 block", async () => {
    const r = await probeLiteLlmMessages({ ...target(async () => message("x", { content: [null] })), model: "claude-a", mode: "plain" });
    expect(r).toMatchObject({ outcome: "ok", textBlocks: 0 });
  });
});

describe("loader SDK (AC-3)", () => {
  it("nạp SDK thất bại -> sdk_missing, không lộ lỗi gốc; phiên bản = missing", async () => {
    const loadSdk = () => Promise.reject(new Error("Cannot find package /secret/path"));
    expect(await probeLiteLlmModels({ ...target(async () => json(200, {})), loadSdk })).toEqual({ outcome: "sdk_missing" });
    expect(await probeLiteLlmMessages({ ...target(async () => json(200, {})), loadSdk, model: "claude-a", mode: "plain" })).toEqual({ outcome: "sdk_missing" });
    expect(await probeSdkVersion(loadSdk)).toBe("missing");
  });
  it("phiên bản SDK thật là 1.19.0", async () => {
    expect(await probeSdkVersion()).toBe("1.19.0");
  });
});
