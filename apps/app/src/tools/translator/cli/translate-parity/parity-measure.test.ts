import { AiCallFailure, FakeAiProvider } from "@app/ai-core";
import { describe, expect, it } from "vitest";
import { createCallMeter, createCountingFetch, type FetchLike } from "./parity-measure.ts";

const req = { systemPrompt: "s", content: "c", outputSchema: {} };

describe("fetch đếm (070 D-8, AC-11)", () => {
  it("chuyển nguyên đối số (cùng đối tượng) và kết quả, chỉ tăng bộ đếm", async () => {
    const seen: unknown[][] = [];
    const response = new Response("x");
    const inner: FetchLike = async (...args) => {
      seen.push(args);
      return response;
    };
    const c = createCountingFetch(inner);
    const init: RequestInit = { method: "POST", body: "b", headers: { a: "1" } };
    expect(c.count()).toBe(0);
    expect(await c.fetch("https://h.test/v1/messages", init)).toBe(response);
    await c.fetch("https://h.test/x");
    expect(c.count()).toBe(2);
    expect(seen[0]![1]).toBe(init);
    expect(seen[1]).toEqual(["https://h.test/x"]);
  });

  it("lỗi của fetch bên trong được ném lại nguyên vẹn, vẫn đếm", async () => {
    const boom = new TypeError("fetch failed");
    const c = createCountingFetch(async () => {
      throw boom;
    });
    await expect(c.fetch("https://h.test")).rejects.toBe(boom);
    expect(c.count()).toBe(1);
  });
});

describe("lớp đo provider (070 D-5)", () => {
  it("ghi ms (làm tròn), kết quả, số request chỉ ở phía API; take lấy rồi xoá", async () => {
    let t = 0;
    let requests = 0;
    const meter = createCallMeter({ elapsed: () => t, requestCount: () => requests });
    const inner = new FakeAiProvider({
      id: "inner",
      script: () => {
        t += 12.6;
        requests += 2;
        return { output: { ok: 1 }, model: "m" };
      },
    });
    const api = meter.wrap("anthropic-api", inner);
    expect(api.id).toBe("inner");
    expect(await api.call(req)).toEqual({ output: { ok: 1 }, model: "m" });
    await meter.wrap("claude-cli", inner).call(req);
    expect(meter.take()).toEqual([
      { ms: 13, result: "ok", requests: 2 },
      { ms: 13, result: "ok" },
    ]);
    expect(meter.take()).toEqual([]);
  });

  it("lỗi: ghi lý do AiCallFailure hoặc internal, ném lại nguyên vẹn; signal được chuyển tiếp", async () => {
    const meter = createCallMeter({ elapsed: () => 0, requestCount: () => 0 });
    const failure = new AiCallFailure("rate_limited", undefined, "status=429");
    await expect(meter.wrap("anthropic-api", new FakeAiProvider({ script: [failure] })).call(req)).rejects.toBe(failure);
    const odd = new RangeError("x");
    await expect(
      meter.wrap("claude-cli", { id: "x", call: () => Promise.reject(odd) }).call(req),
    ).rejects.toBe(odd);
    const ac = new AbortController();
    ac.abort();
    await expect(meter.wrap("claude-cli", new FakeAiProvider({ script: ["hang"] })).call(req, { signal: ac.signal })).rejects.toMatchObject({ reason: "aborted" });
    expect(meter.take()).toEqual([
      { ms: 0, result: "rate_limited", requests: 0 },
      { ms: 0, result: "internal" },
      { ms: 0, result: "aborted" },
    ]);
  });
});
