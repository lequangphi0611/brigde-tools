import { describe, expect, it } from "vitest";
import { AiCallFailure } from "../application/ai-call-failure.ts";
import { runAiProviderContract } from "../application/ai-provider.contract.ts";
import { FakeAiProvider } from "./fake-ai-provider.ts";

runAiProviderContract("FakeAiProvider", {
  create: (scenario) => {
    const step = {
      ok: { output: { translation: "[vi] x" }, model: "fake-model" },
      garbage: new AiCallFailure("bad_output"),
      fail: new AiCallFailure("process_failed", undefined, "fake: not logged in"),
      hang: "hang" as const,
    }[scenario];
    const provider = new FakeAiProvider({ script: [step] });
    return { provider, engineCalls: () => provider.requests.length };
  },
});

describe("FakeAiProvider credential (AC-13)", () => {
  const credential = { token: "sk-test-SECRET", baseUrl: "https://llm.internal.test" };
  const request = { systemPrompt: "s", content: "c", outputSchema: {}, credential };

  it("mặc định từ chối credential_unsupported, không lộ bí mật, không ghi request", async () => {
    const p = new FakeAiProvider({ script: [{ output: {} }] });
    const e = await p.call(request).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(AiCallFailure);
    expect((e as AiCallFailure).reason).toBe("credential_unsupported");
    for (const s of [(e as Error).message, (e as AiCallFailure).diagnostic, String(e)]) {
      expect(s).not.toContain("sk-test-SECRET");
      expect(s).not.toContain("llm.internal.test");
    }
    expect(p.requests).toEqual([]);
  });

  it("acceptsCredential = true: thành công và ghi lại credential", async () => {
    const p = new FakeAiProvider({ script: [{ output: { ok: 1 } }], acceptsCredential: true });
    expect((await p.call(request)).output).toEqual({ ok: 1 });
    expect(p.requests[0]?.credential).toEqual(credential);
  });

  it("kịch bản theo hàm nhận request và chỉ số lần gọi", async () => {
    const p = new FakeAiProvider({ script: (_r, i) => ({ output: { i } }) });
    expect((await p.call({ systemPrompt: "s", content: "c", outputSchema: {} })).output).toEqual({ i: 0 });
    expect((await p.call({ systemPrompt: "s", content: "c", outputSchema: {} })).output).toEqual({ i: 1 });
  });
});

describe("FakeAiProvider usage (121)", () => {
  it("trả usage khi bước kịch bản có, vắng thì không", async () => {
    const p = new FakeAiProvider({ script: [{ output: {}, usage: { outputTokens: 9 } }, { output: {} }] });
    const req = { systemPrompt: "s", content: "c", outputSchema: {} };
    expect((await p.call(req)).usage).toEqual({ outputTokens: 9 });
    expect((await p.call(req)).usage).toBeUndefined();
  });

  it("AiCallFailure.outputLimitReached mặc định false", () => {
    expect(new AiCallFailure("bad_output").outputLimitReached).toBe(false);
    expect(new AiCallFailure("bad_output", undefined, "d", true).outputLimitReached).toBe(true);
  });
});
