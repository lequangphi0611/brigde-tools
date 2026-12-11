import { describe, expect, it } from "vitest";
import { aiProviderOf, apiUnavailableReason, isAiProviderId } from "./ai-provider.ts";
import type { SecretState } from "./secret-state.ts";

describe("071 provider AI của app (domain)", () => {
  it("AC-14 vắng hoặc giá trị lạ → claude-cli", () => {
    expect(aiProviderOf(null)).toBe("claude-cli");
    expect(aiProviderOf("agent-sdk")).toBe("claude-cli");
    expect(aiProviderOf("")).toBe("claude-cli");
    expect(aiProviderOf("Anthropic-API")).toBe("claude-cli");
    expect(aiProviderOf("claude-cli")).toBe("claude-cli");
    expect(aiProviderOf("anthropic-api")).toBe("anthropic-api");
  });

  it("isAiProviderId chỉ nhận hai id", () => {
    expect(["claude-cli", "anthropic-api", "agent-sdk", 1, null].map(isAiProviderId)).toEqual([true, true, false, false, false]);
  });

  it("AC-2/AC-4 lý do theo thứ tự base URL trước, key sau; null khi cả hai set", () => {
    const cases: Array<[SecretState, SecretState, string | null]> = [
      ["not_set", "not_set", "base_url_not_set"],
      ["not_set", "set", "base_url_not_set"],
      ["needs_reentry", "needs_reentry", "base_url_needs_reentry"],
      ["needs_reentry", "set", "base_url_needs_reentry"],
      ["set", "not_set", "key_not_set"],
      ["set", "needs_reentry", "key_needs_reentry"],
      ["set", "set", null],
    ];
    for (const [base, key, want] of cases) expect(apiUnavailableReason(base, key)).toBe(want);
  });
});
