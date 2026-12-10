import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  AgentSdkProbeFailure, loadAgentSdkQuery, probeAgentSdkCall, probeAgentSdkModels,
  type AgentSdkMessage, type AgentSdkQuery, type AgentSdkQueryFn,
} from "./agent-sdk-probe.ts";
import { SDK_PROBE_PROMPT, type ProbeCallInput } from "./probe-options.ts";

const input: ProbeCallInput = {
  credentialVar: "ANTHROPIC_AUTH_TOKEN", token: "sk-admin-SECRET-123", baseUrl: "https://litellm.noibo.example/v1",
  settingSources: "none", model: "sonnet", timeoutMs: 2000, passthroughEnv: { PATH: "/bin" },
};

const init = (over: Partial<AgentSdkMessage> = {}): AgentSdkMessage => ({
  type: "system", subtype: "init", apiKeySource: "none", claude_code_version: "2.1.329", model: "claude-sonnet-4-5", tools: [], mcp_servers: [], ...over,
});
const success: AgentSdkMessage = { type: "result", subtype: "success", is_error: false, usage: { input_tokens: 24, output_tokens: 3 } };

function script(msgs: AgentSdkMessage[], extra: Partial<AgentSdkQuery> = {}): AgentSdkQuery {
  return {
    async *[Symbol.asyncIterator]() {
      for (const m of msgs) yield m;
    },
    supportedModels: async () => [],
    ...extra,
  };
}
const fakeQuery = (q: AgentSdkQuery | ((p: Parameters<AgentSdkQueryFn>[0]) => AgentSdkQuery)): AgentSdkQueryFn => (p) => (typeof q === "function" ? q(p) : q);

describe("064 AC-3 SDK chưa cài", () => {
  it("loader tiêm vào ném lỗi → AgentSdkProbeFailure sdk_not_installed, không lộ lỗi gốc", async () => {
    const e = await loadAgentSdkQuery(async () => {
      throw new Error("Cannot find module C:\\secret\\path");
    }).catch((x) => x);
    expect(e).toBeInstanceOf(AgentSdkProbeFailure);
    expect(e.code).toBe("sdk_not_installed");
    expect(e.message).toBe("sdk_not_installed");
    await expect(loadAgentSdkQuery(async () => ({}))).rejects.toMatchObject({ code: "sdk_not_installed" });
  });
  it("loader hợp lệ bọc query()", async () => {
    let got: unknown;
    const q = await loadAgentSdkQuery(async () => ({ query: (p: unknown) => ((got = p), script([])) }));
    q({ prompt: "p", options: {} as never });
    expect(got).toMatchObject({ prompt: "p" });
  });
});

describe("064 AC-4 bộ tuỳ chọn cố định, cwd tạm", () => {
  it("prompt/options đúng; cwd mới, rỗng lúc gọi, bị xoá sau đó; env đúng", async () => {
    let seen: Parameters<AgentSdkQueryFn>[0] | undefined;
    let cwdEmpty = false;
    const r = await probeAgentSdkCall(
      input,
      { query: fakeQuery((p) => ((seen = p), (cwdEmpty = readdirSync(p.options.cwd).length === 0), script([init(), success]))) },
    );
    expect(r.outcome).toBe("ok");
    expect(seen?.prompt).toBe(SDK_PROBE_PROMPT);
    expect(seen?.options).toMatchObject({ tools: [], maxTurns: 1, persistSession: false, strictMcpConfig: true, settingSources: [] });
    expect(path.basename(seen?.options.cwd ?? "")).toMatch(/^ghit-sdk-/);
    expect(cwdEmpty).toBe(true);
    expect(existsSync(seen?.options.cwd ?? "")).toBe(false);
    expect(seen?.options.env.ANTHROPIC_AUTH_TOKEN).toBe(input.token);
  });

  it("cwd bị xoá cả khi SDK ném lỗi hoặc hết giờ", async () => {
    const dirs: string[] = [];
    const q = fakeQuery((p) => (dirs.push(p.options.cwd), { ...script([]), [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(new Error("boom")) }) }));
    await probeAgentSdkCall(input, { query: q });
    const hang = fakeQuery((p) => (dirs.push(p.options.cwd), { ...script([]), [Symbol.asyncIterator]: () => ({ next: () => new Promise<never>(() => {}) }) }));
    await probeAgentSdkCall({ ...input, timeoutMs: 20 }, { query: hang });
    expect(dirs).toHaveLength(2);
    for (const d of dirs) expect(existsSync(d)).toBe(false);
  });

  it("makeTempDir/removeDir tiêm vào được dùng", async () => {
    const base = mkdtempSync(path.join(tmpdir(), "t-"));
    let removed = "";
    await probeAgentSdkCall(input, { query: fakeQuery(script([init(), success])), makeTempDir: async () => base, removeDir: async (d) => ((removed = d), rmSync(d, { recursive: true })) });
    expect(removed).toBe(base);
  });
});

describe("064 AC-7 phân loại mã", () => {
  const run = (msgs: AgentSdkMessage[] | AgentSdkQuery, timeoutMs = 2000) =>
    probeAgentSdkCall({ ...input, timeoutMs }, { query: fakeQuery(Array.isArray(msgs) ? script(msgs) : msgs) });

  it("assistant error → mã đó (ưu tiên hơn is_error)", async () => {
    const r = await run([init(), { type: "assistant", error: "model_not_found" }, { type: "result", subtype: "success", is_error: true }]);
    expect(r).toMatchObject({ outcome: "rejected", code: "model_not_found" });
    expect((await run([{ type: "assistant", error: "authentication_failed" }, success])).outcome).toBe("ok");
  });
  it("assistant error ngoài enum → unknown", async () => {
    expect((await run([{ type: "assistant", error: "weird: sk-admin-SECRET-123" }])).code).toBe("unknown");
  });
  it("result subtype lỗi → subtype", async () => {
    expect((await run([init(), { type: "result", subtype: "error_during_execution", is_error: true }])).code).toBe("error_during_execution");
    expect((await run([init(), { type: "result", subtype: "<<lạ>>", is_error: true }])).code).toBe("api_error");
  });
  it("is_error không có enum → api_error", async () => {
    expect((await run([init(), { type: "result", subtype: "success", is_error: true }])).code).toBe("api_error");
  });
  it("không có result → no_result", async () => {
    expect((await run([init()])).code).toBe("no_result");
  });
  it("SDK ném lỗi chứa key và URL → sdk_error, không lộ message", async () => {
    const q: AgentSdkQuery = { ...script([]), [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(new Error(`fail ${input.token} ${input.baseUrl}`)) }) };
    const r = await run(q);
    expect(r.code).toBe("sdk_error");
    expect(JSON.stringify(r)).not.toMatch(/SECRET|litellm|noibo/);
  });
  it("treo quá timeout → huỷ qua abortController, code timeout, ms ~ timeout", async () => {
    let ac: AbortController | undefined;
    const q = fakeQuery((p) => ((ac = p.options.abortController), { ...script([]), [Symbol.asyncIterator]: () => ({ next: () => new Promise<never>(() => {}) }) }));
    const t0 = Date.now();
    const r = await probeAgentSdkCall({ ...input, timeoutMs: 50 }, { query: q });
    expect(r.code).toBe("timeout");
    expect(ac?.signal.aborted).toBe(true);
    expect(Date.now() - t0).toBeLessThan(1500);
  });
  it("close() được gọi", async () => {
    let closed = false;
    await run(script([init(), success], { close: () => void (closed = true) }));
    expect(closed).toBe(true);
  });
});

describe("064 AC-7/AC-14 lọc chuỗi, không lộ nội dung", () => {
  it("apiKeySource ngoài enum → other; model/claudeCode không khớp → custom; kết quả không chứa văn bản model", async () => {
    const r = await probeAgentSdkCall(input, {
      query: fakeQuery(
        script([
          init({ apiKeySource: "https://litellm.noibo.example", model: "https://litellm.noibo.example/x", claude_code_version: "a b", tools: ["Bash"], mcp_servers: [{}, {}] }),
          { type: "assistant", text: "CONTENT-CANARY" } as AgentSdkMessage,
          { ...success, result: "CONTENT-CANARY" } as AgentSdkMessage,
        ]),
      ),
    });
    expect(r).toMatchObject({ apiKeySource: "other", model: "custom", claudeCodeVersion: "custom", toolsCount: 1, mcpCount: 2, inputTokens: 24, outputTokens: 3 });
    expect(JSON.stringify(r)).not.toMatch(/CONTENT-CANARY|noibo/);
  });
  it("apiProvider từ accountInfo (enum; lạ → other; lỗi → null); email không lọt", async () => {
    const mk = (info: NonNullable<AgentSdkQuery["accountInfo"]>) => probeAgentSdkCall(input, { query: fakeQuery(script([init(), success], { accountInfo: info })) });
    expect((await mk(async () => ({ apiProvider: "gateway", email: "a@b.c" } as never))).apiProvider).toBe("gateway");
    expect((await mk(async () => ({ apiProvider: "http://x" }))).apiProvider).toBe("other");
    expect((await mk(async () => Promise.reject(new Error("x")))).apiProvider).toBeNull();
    expect(JSON.stringify(await mk(async () => ({ apiProvider: "gateway", email: "a@b.c" } as never)))).not.toContain("a@b.c");
  });
  it("stderr của SDK được che key trước khi tới onStderr", async () => {
    const lines: string[] = [];
    await probeAgentSdkCall({ ...input, onStderr: (d) => lines.push(d) }, {
      query: fakeQuery((p) => (p.options.stderr(`auth ${input.token} at https://litellm.noibo.example/v1`), script([init(), success]))),
    });
    expect(lines).toEqual(["auth *** at https://litellm.noibo.example/v1"]);
  });
});

describe("064 AC-12 supportedModels", () => {
  it("chỉ in tên id Claude/alias; đếm tổng; sắp xếp", async () => {
    const q = script([], { supportedModels: async () => [{ value: "sonnet" }, { value: "claude-opus-4-1" }, { value: "Noi bo", resolvedModel: "gpt-x" }] });
    expect(await probeAgentSdkModels(input, { query: fakeQuery(q) })).toEqual({ total: 3, names: ["claude-opus-4-1", "sonnet"] });
  });
  it("lỗi → AgentSdkProbeFailure sdk_error; treo → timeout; luôn settingSources []", async () => {
    await expect(probeAgentSdkModels(input, { query: fakeQuery(script([], { supportedModels: () => Promise.reject(new Error("k")) })) })).rejects.toMatchObject({ code: "sdk_error" });
    let opt: unknown;
    const hang = fakeQuery((p) => ((opt = p.options.settingSources), script([], { supportedModels: () => new Promise<never>(() => {}) })));
    await expect(probeAgentSdkModels({ ...input, settingSources: "default", timeoutMs: 30 }, { query: hang })).rejects.toMatchObject({ code: "timeout" });
    expect(opt).toEqual([]);
  });
});
