import type { MessagesProbeResult, ModelsProbeResult } from "@app/ai-core/anthropic-api";
import { describe, expect, it } from "vitest";
import { decideLiteLlmCheck, exitCodeFor, type Step, type VerdictInput } from "./litellm-check-verdict.ts";

const modelsOk = (claudeCount = 3, total = 9): ModelsProbeResult => ({ outcome: "ok", status: 200, ms: 1, total, claudeIds: [], claudeCount, otherCount: total - claudeCount, litellmVersion: "1.77.3" });
const http = (status: number, type: string | null = null): MessagesProbeResult & ModelsProbeResult => ({ outcome: "http", status, type, errorCode: null, ms: 1 });
const net = (kind: "dns" | "tls_untrusted" = "tls_untrusted"): MessagesProbeResult & ModelsProbeResult => ({ outcome: "network", kind, cause: "X", ms: 1 });
type OkMsg = Extract<MessagesProbeResult, { outcome: "ok" }>;
const callOk = (model = "claude-sonnet-4-5"): OkMsg => ({ outcome: "ok", status: 200, ms: 1, model, stopReason: "end_turn", inputTokens: 1, outputTokens: 1, textBlocks: 1 });
const structuredOk = (json: "strict" | "fenced" | "not_json", schema?: "ok" | "mismatch"): MessagesProbeResult => ({ ...callOk(), json, ...(schema ? { schema } : {}) });
const skip = (reason: string): Step<MessagesProbeResult> => ({ outcome: "skip", reason });

function input(over: Partial<VerdictInput> = {}): VerdictInput {
  return {
    models: { bearer: modelsOk(), xApiKey: http(401, "authentication_error") as ModelsProbeResult },
    call: { bearer: callOk(), xApiKey: http(401, "authentication_error") },
    structured: { outputConfig: structuredOk("strict", "ok"), prompt: structuredOk("strict", "ok") },
    fakeToken: http(401, "authentication_error"),
    ...over,
  };
}

describe("decideLiteLlmCheck (AC-13, AC-8)", () => {
  it("đường vui: continue, exit 0", () => {
    const v = decideLiteLlmCheck(input());
    expect(v).toMatchObject({ g18: "pass", g2: "pass", auth: "bearer", modelsAuth: "bearer", messages: "pass", g4: "pass", g17: "pass", structured: "output_config", authEnforced: "yes", decision: "continue" });
    expect(exitCodeFor(v.decision)).toBe(0);
  });

  it("auth: cả hai kiểu 200 -> bearer,x-api-key; chỉ x-api-key -> x-api-key", () => {
    expect(decideLiteLlmCheck(input({ call: { bearer: callOk(), xApiKey: callOk() } })).auth).toBe("bearer,x-api-key");
    expect(decideLiteLlmCheck(input({ call: { bearer: http(401), xApiKey: callOk() } })).auth).toBe("x-api-key");
  });

  it("g17: fallback khi output_config 400 và prompt fenced ok; fail khi cả hai không đạt; vẫn continue", () => {
    const fb = decideLiteLlmCheck(input({ structured: { outputConfig: http(400, "invalid_request_error"), prompt: structuredOk("fenced", "ok") } }));
    expect(fb).toMatchObject({ g17: "fallback", structured: "prompt", decision: "continue" });
    const fail = decideLiteLlmCheck(input({ structured: { outputConfig: structuredOk("not_json"), prompt: structuredOk("strict", "mismatch") } }));
    expect(fail).toMatchObject({ g17: "fail", structured: "none", decision: "continue" });
  });

  it("g17: output_config fenced không tính là đạt; skipped -> incomplete", () => {
    expect(decideLiteLlmCheck(input({ structured: { outputConfig: structuredOk("fenced", "ok"), prompt: structuredOk("strict", "ok") } })).g17).toBe("fallback");
    const sk = decideLiteLlmCheck(input({ structured: { outputConfig: skip("x"), prompt: skip("x") } }));
    expect(sk).toMatchObject({ g17: "skipped", decision: "incomplete" });
    expect(exitCodeFor(sk.decision)).toBe(1);
  });

  it("messages fail (404/405 không type, g18 pass) -> stop", () => {
    const v = decideLiteLlmCheck(input({ call: { bearer: http(404), xApiKey: http(405) }, structured: { outputConfig: skip("no_working_auth"), prompt: skip("no_working_auth") } }));
    expect(v).toMatchObject({ messages: "fail", decision: "stop" });
  });

  it("404 có type not_found_error hoặc 400 -> messages unknown, không stop", () => {
    const a = decideLiteLlmCheck(input({ call: { bearer: http(404, "not_found_error"), xApiKey: http(404, "not_found_error") } }));
    expect(a).toMatchObject({ messages: "unknown", decision: "incomplete" });
    const b = decideLiteLlmCheck(input({ call: { bearer: http(400, "invalid_request_error"), xApiKey: http(400, "invalid_request_error") } }));
    expect(b.messages).toBe("unknown");
  });

  it("082 AC-3: g4 fail khi models OK nhưng total=0 và không call OK -> stop", () => {
    const v = decideLiteLlmCheck(input({ models: { bearer: modelsOk(0, 0), xApiKey: http(401) as ModelsProbeResult }, call: { bearer: skip("model_unset"), xApiKey: skip("model_unset") } }));
    expect(v).toMatchObject({ g4: "fail", decision: "stop" });
  });

  it("082 AC-1: model alias (claude=0) mà call OK -> g4 pass, continue", () => {
    const v = decideLiteLlmCheck(input({ models: { bearer: modelsOk(0, 1), xApiKey: modelsOk(0, 1) }, call: { bearer: callOk("custom"), xApiKey: callOk("custom") } }));
    expect(v).toMatchObject({ g4: "pass", decision: "continue" });
  });

  it("082 AC-2: không nhập model, models total>=1 dù claude=0 -> g4 pass, incomplete (không stop)", () => {
    const v = decideLiteLlmCheck(
      input({
        models: { bearer: modelsOk(0, 1), xApiKey: modelsOk(0, 1) },
        call: { bearer: skip("model_unset"), xApiKey: skip("model_unset") },
        structured: { outputConfig: skip("model_unset"), prompt: skip("model_unset") },
      }),
    );
    expect(v).toMatchObject({ g4: "pass", decision: "incomplete" });
  });

  it("082 AC-4: call 403 cả hai (model không được phép), token giả 401 -> g2 unknown, incomplete", () => {
    const v = decideLiteLlmCheck(
      input({
        models: { bearer: modelsOk(0, 1), xApiKey: modelsOk(0, 1) },
        call: { bearer: http(403), xApiKey: http(403) },
        structured: { outputConfig: skip("no_working_auth"), prompt: skip("no_working_auth") },
      }),
    );
    expect(v).toMatchObject({ g2: "unknown", g4: "pass", decision: "incomplete" });
  });

  it("g4 pass nhờ models claude>=1 dù model call là custom", () => {
    expect(decideLiteLlmCheck(input({ call: { bearer: callOk("custom"), xApiKey: http(401) } })).g4).toBe("pass");
    expect(decideLiteLlmCheck(input({ models: { bearer: modelsOk(0), xApiKey: http(401) as ModelsProbeResult }, call: { bearer: callOk("claude-a"), xApiKey: http(401) } })).g4).toBe("pass");
  });

  it("g18 fail: mọi request network -> fix_network, kèm kind đầu tiên", () => {
    const v = decideLiteLlmCheck({
      models: { bearer: net("tls_untrusted") as ModelsProbeResult, xApiKey: net("dns") as ModelsProbeResult },
      call: { bearer: skip("network"), xApiKey: skip("network") },
      structured: { outputConfig: skip("network"), prompt: skip("network") },
      fakeToken: skip("network") as unknown as MessagesProbeResult,
    });
    expect(v).toMatchObject({ g18: "fail", network: "tls_untrusted", decision: "fix_network" });
    expect(exitCodeFor(v.decision)).toBe(1);
  });

  it("082 AC-5: g2 fail: call 401 cả hai và token giả cũng 401 -> ask_litellm_ops", () => {
    const v = decideLiteLlmCheck(input({ call: { bearer: http(401), xApiKey: http(401) }, structured: { outputConfig: skip("no_working_auth"), prompt: skip("no_working_auth") } }));
    expect(v).toMatchObject({ g2: "fail", decision: "ask_litellm_ops" });
  });

  it("g2 unknown khi key bị từ chối nhưng token giả được nhận (LiteLLM không kiểm key)", () => {
    const v = decideLiteLlmCheck(input({ call: { bearer: http(401), xApiKey: http(401) }, fakeToken: callOk() }));
    expect(v).toMatchObject({ g2: "unknown", authEnforced: "no", decision: "incomplete" });
  });

  it("authEnforced no không đổi decision khi mọi thứ khác pass", () => {
    const v = decideLiteLlmCheck(input({ fakeToken: callOk() }));
    expect(v).toMatchObject({ authEnforced: "no", decision: "continue" });
  });

  it("chế độ chỉ liệt kê -> incomplete, modelsAuth ghi nhận", () => {
    const v = decideLiteLlmCheck(
      input({ call: { bearer: skip("model_unset"), xApiKey: skip("model_unset") }, structured: { outputConfig: skip("model_unset"), prompt: skip("model_unset") } }),
    );
    expect(v).toMatchObject({ g2: "unknown", messages: "unknown", g4: "pass", g17: "skipped", modelsAuth: "bearer", decision: "incomplete" });
  });

  it("stop ưu tiên hơn fix_network và ask_litellm_ops", () => {
    const v = decideLiteLlmCheck(input({ models: { bearer: modelsOk(0, 0), xApiKey: http(401) as ModelsProbeResult }, call: { bearer: http(401), xApiKey: http(401) } }));
    expect(v.decision).toBe("stop");
  });
});
