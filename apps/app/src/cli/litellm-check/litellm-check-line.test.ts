import type { MessagesProbeResult } from "@app/ai-core/anthropic-api";
import { describe, expect, it } from "vitest";
import { baseUrlHash } from "./litellm-check-input.ts";
import { cheapLine, envLine, failLine, line, modelsLine, resultLine, structuredLine } from "./litellm-check-line.ts";
import { decideLiteLlmCheck } from "./litellm-check-verdict.ts";

describe("envLine (AC-11)", () => {
  const base = { nodeVersion: "v24.9.0", sdkVersion: "1.19.0", platform: "win32", baseUrl: "https://litellm.noibo.example/proxy/v1", model: undefined, env: {}, execArgv: [] };

  it("chỉ tên biến và băm, không giá trị", () => {
    const l = envLine({
      ...base,
      model: "noi-bo-alias",
      env: { NODE_EXTRA_CA_CERTS: "C:\\secret\\ca.pem", HTTPS_PROXY: "http://proxy.noibo.example:8080", NODE_OPTIONS: "--use-system-ca", ANTHROPIC_LOG: "debug", ANTHROPIC_API_KEY: "sk-leak" },
    });
    expect(l).toContain(`hash=${baseUrlHash("https://litellm.noibo.example/proxy/v1")}`);
    for (const part of ["base=https", "basePath=v1", "tlsEnv=NODE_EXTRA_CA_CERTS", "proxyEnv=HTTPS_PROXY", "systemCa=yes", "anthropicEnv=ANTHROPIC_API_KEY,ANTHROPIC_LOG", "model=custom"]) expect(l).toContain(part);
    expect(l).not.toMatch(/noibo|proxy\/|secret|sk-leak|debug/);
  });
  it("model Claude in nguyên tên, vắng in unset; execArgv cũng tính systemCa; mặc định none/no", () => {
    expect(envLine({ ...base, model: "claude-sonnet-4-5" })).toContain("model=claude-sonnet-4-5");
    const l = envLine({ ...base, execArgv: ["--use-system-ca"] });
    expect(l).toContain("model=unset");
    expect(l).toContain("systemCa=yes");
    const d = envLine(base);
    expect(d).toContain("tlsEnv=none");
    expect(d).toContain("proxyEnv=none");
    expect(d).toContain("systemCa=no");
    expect(d).toContain("anthropicEnv=none");
  });
  it("sdk=missing", () => {
    expect(envLine({ ...base, sdkVersion: "missing" })).toContain("sdk=missing");
  });
});

describe("dòng bước", () => {
  const ok: Extract<MessagesProbeResult, { outcome: "ok" }> = { outcome: "ok", status: 200, ms: 5, model: "claude-a", stopReason: "end_turn", inputTokens: 1, outputTokens: 2, textBlocks: 1 };
  it("failLine, line bỏ giá trị rỗng", () => {
    expect(failLine("token_unset")).toBe("litellm-check FAIL token_unset");
    expect(line("x", "OK", [["a", 1], ["b", null], ["c", "z"]])).toBe("litellm-check x OK a=1 c=z");
  });
  it("models OK / FAIL / network", () => {
    expect(modelsLine("bearer", { outcome: "ok", status: 200, ms: 3, total: 4, claudeIds: ["anthropic/claude-haiku-4-5", "claude-sonnet-4-5"], claudeCount: 2, otherCount: 2, litellmVersion: "1.77.3" })).toBe(
      "litellm-check models OK auth=bearer status=200 total=4 claude=2 names=anthropic/claude-haiku-4-5,claude-sonnet-4-5 other=2 litellm=1.77.3 ms=3",
    );
    expect(modelsLine("x-api-key", { outcome: "http", status: 401, type: "authentication_error", errorCode: null, ms: 9 })).toBe("litellm-check models FAIL auth=x-api-key status=401 type=authentication_error ms=9");
    expect(modelsLine("bearer", { outcome: "network", kind: "tls_untrusted", cause: "SELF_SIGNED_CERT_IN_CHAIN", ms: 40 })).toBe(
      "litellm-check models FAIL auth=bearer network=tls_untrusted cause=SELF_SIGNED_CERT_IN_CHAIN ms=40",
    );
    expect(modelsLine("bearer", { outcome: "http", status: 200, type: null, errorCode: "bad_output", ms: 1 })).toContain("status=200 code=bad_output");
  });
  it("structured: mức theo kết quả", () => {
    expect(structuredLine("output_config", "bearer", { ...ok, json: "strict", schema: "ok" })).toContain("structured OK mode=output_config auth=bearer status=200 json=strict schema=ok");
    expect(structuredLine("output_config", "bearer", { ...ok, json: "not_json" })).toContain("structured WARN mode=output_config auth=bearer status=200 json=not_json");
    expect(structuredLine("output_config", "bearer", { ...ok, json: "strict", schema: "mismatch" })).toContain("WARN");
    expect(structuredLine("prompt", "bearer", { ...ok, json: "fenced", schema: "ok" })).toContain("structured OK mode=prompt auth=bearer status=200 json=fenced schema=ok");
    expect(structuredLine("output_config", "bearer", { outcome: "http", status: 400, type: "invalid_request_error", errorCode: null, ms: 1 })).toContain("FAIL mode=output_config auth=bearer status=400 type=invalid_request_error");
    expect(structuredLine("prompt", null, { outcome: "skip", reason: "no_working_auth" })).toBe("litellm-check structured SKIP mode=prompt reason=no_working_auth");
  });
  it("cheap", () => {
    expect(cheapLine("fake_token", { outcome: "http", status: 401, type: "authentication_error", errorCode: null, ms: 1 })).toBe("litellm-check cheap OK kind=fake_token status=401 type=authentication_error ms=1");
    expect(cheapLine("fake_token", ok)).toContain("cheap WARN kind=fake_token status=200");
    expect(cheapLine("bad_url", { outcome: "network", kind: "dns", cause: "ENOTFOUND", ms: 30 })).toBe("litellm-check cheap OK kind=bad_url network=dns cause=ENOTFOUND ms=30");
  });
  it("RESULT", () => {
    const m = { outcome: "ok" as const, status: 200, ms: 1, total: 1, claudeIds: ["claude-a"], claudeCount: 1, otherCount: 0, litellmVersion: "1.0.0" };
    const v = decideLiteLlmCheck({
      models: { bearer: m, xApiKey: m },
      call: { bearer: ok, xApiKey: { outcome: "http", status: 401, type: null, errorCode: null, ms: 1 } },
      structured: { outputConfig: { ...ok, json: "strict", schema: "ok" }, prompt: { ...ok, json: "strict", schema: "ok" } },
      fakeToken: { outcome: "http", status: 401, type: null, errorCode: null, ms: 1 },
    });
    expect(resultLine(v)).toBe(
      "litellm-check RESULT g18=pass g2=pass auth=bearer modelsAuth=bearer,x-api-key messages=pass g4=pass g17=pass structured=output_config authEnforced=yes decision=continue",
    );
  });
});
