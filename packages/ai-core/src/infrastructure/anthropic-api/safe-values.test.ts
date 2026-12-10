import { describe, expect, it } from "vitest";
import { isClaudeId, safeErrorCode, safeErrorType, safeLiteLlmVersion, safeModel, safeStopReason } from "./safe-values.ts";

describe("safe-values (D-5)", () => {
  it("id Claude", () => {
    for (const ok of ["claude-sonnet-4-5", "anthropic/claude-haiku-4-5", "claude-opus-4-1@20250805", "claude-3.5-sonnet"]) expect(isClaudeId(ok)).toBe(true);
    for (const bad of ["gpt-x", "noi-bo-alias", "claude-", "bedrock/claude-x", "claude-x y", `claude-${"a".repeat(80)}`, 5, null]) expect(isClaudeId(bad)).toBe(false);
    expect(safeModel("noi-bo-alias")).toBe("custom");
    expect(safeModel("claude-sonnet-4-5")).toBe("claude-sonnet-4-5");
  });
  it("type, errorCode, stop, version", () => {
    expect(safeErrorType("authentication_error")).toBe("authentication_error");
    expect(safeErrorType("sk-secret")).toBe("other");
    expect(safeErrorType(undefined)).toBeNull();
    expect(safeErrorCode("budget_exceeded")).toBe("budget_exceeded");
    expect(safeErrorCode("Key sk-1")).toBe("other");
    expect(safeErrorCode(null)).toBeNull();
    expect(safeStopReason("refusal")).toBe("refusal");
    expect(safeStopReason("weird")).toBe("other");
    expect(safeLiteLlmVersion("1.77.3")).toBe("1.77.3");
    expect(safeLiteLlmVersion("host.noibo.example")).toBe("unknown");
    expect(safeLiteLlmVersion(null)).toBe("unknown");
  });
});
