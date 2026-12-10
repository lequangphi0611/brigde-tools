import { describe, expect, it } from "vitest";
import {
  SDK_PROBE_PROMPT, buildProbeEnv, buildProbeOptions, collectPassthroughEnv, isPublicClaudeId, isPublicClaudeIdOrAlias,
  parentClaudeEnvNames, redactSecrets, safeId, type ProbeCallInput,
} from "./probe-options.ts";

const base: ProbeCallInput = {
  credentialVar: "ANTHROPIC_AUTH_TOKEN", token: "tok", baseUrl: "https://gw.example", settingSources: "none",
  model: "sonnet", timeoutMs: 1000, passthroughEnv: { PATH: "/bin", HTTPS_PROXY: "http://p" },
};

describe("064 AC-4 tuỳ chọn cố định", () => {
  it("tools rỗng, 1 lượt, không lưu phiên, strictMcp; settingSources [] khi none, vắng khi default", () => {
    const ac = new AbortController();
    const o = buildProbeOptions(base, { cwd: "/t", abortController: ac, stderr: () => {} });
    expect(o).toMatchObject({ tools: [], maxTurns: 1, persistSession: false, strictMcpConfig: true, settingSources: [], cwd: "/t", model: "sonnet" });
    expect(o.abortController).toBe(ac);
    const d = buildProbeOptions({ ...base, settingSources: "default" }, { cwd: "/t", abortController: ac, stderr: () => {} });
    expect("settingSources" in d).toBe(false);
    expect("pathToClaudeCodeExecutable" in o).toBe(false);
    expect(buildProbeOptions({ ...base, claudePath: "/x/claude" }, { cwd: "/t", abortController: ac, stderr: () => {} }).pathToClaudeCodeExecutable).toBe("/x/claude");
    expect(SDK_PROBE_PROMPT.length).toBeGreaterThan(5);
  });

  it("env: đúng một credential, base URL, hai cờ; passthrough nhưng không ANTHROPIC_*/CLAUDE_*", () => {
    const env = buildProbeEnv({ ...base, passthroughEnv: { PATH: "/bin", ANTHROPIC_API_KEY: "x", CLAUDE_CONFIG_DIR: "/c" } });
    expect(env).toEqual({
      PATH: "/bin", ANTHROPIC_BASE_URL: "https://gw.example", ANTHROPIC_AUTH_TOKEN: "tok",
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
    });
    expect(buildProbeEnv({ ...base, credentialVar: "ANTHROPIC_API_KEY" }).ANTHROPIC_AUTH_TOKEN).toBeUndefined();
  });

  it("collectPassthroughEnv: chỉ danh sách cho phép (không phân biệt hoa thường), bỏ ANTHROPIC_/CLAUDE_/biến lạ", () => {
    const got = collectPassthroughEnv({
      PATH: "/bin", Path: "C:\\x", SystemRoot: "C:\\Windows", TEMP: "t", USERPROFILE: "u", HTTPS_PROXY: "p", NODE_EXTRA_CA_CERTS: "ca",
      ANTHROPIC_BASE_URL: "https://evil", ANTHROPIC_API_KEY: "k", CLAUDE_CONFIG_DIR: "c", SECRET_THING: "s", UNSET: undefined,
    });
    expect(Object.keys(got).sort()).toEqual(["HTTPS_PROXY", "NODE_EXTRA_CA_CERTS", "PATH", "Path", "SystemRoot", "TEMP", "USERPROFILE"]);
  });

  it("parentClaudeEnvNames chỉ trả tên, sắp xếp", () => {
    expect(parentClaudeEnvNames({ ANTHROPIC_API_KEY: "k", CLAUDE_CONFIG_DIR: "c", PATH: "p", ANTHROPIC_BASE_URL: "u" })).toEqual([
      "ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "CLAUDE_CONFIG_DIR",
    ]);
  });
});

describe("che bí mật và lọc chuỗi", () => {
  it("redactSecrets thay mọi lần xuất hiện", () => {
    expect(redactSecrets("a sk-1 b sk-1 c", ["sk-1"])).toBe("a *** b *** c");
    expect(redactSecrets("x", [""])).toBe("x");
  });
  it("safeId / mẫu id Claude", () => {
    expect(safeId("claude-sonnet-4-5")).toBe("claude-sonnet-4-5");
    expect(safeId("https://x.example")).toBe("custom");
    expect(safeId("a b")).toBe("custom");
    expect(safeId(undefined)).toBe("custom");
    expect(isPublicClaudeId("anthropic/claude-haiku-4-5")).toBe(true);
    expect(isPublicClaudeId("Claude-x")).toBe(false);
    expect(isPublicClaudeId("sonnet")).toBe(false);
    expect(isPublicClaudeIdOrAlias("sonnet")).toBe(true);
    expect(isPublicClaudeIdOrAlias("gpt-x")).toBe(false);
  });
});
