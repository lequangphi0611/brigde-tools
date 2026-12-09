import { describe, expect, it } from "vitest";
import { ClaudeCliProvider } from "./infrastructure/claude-cli/claude-cli-provider.ts";
import { FakeAiProvider } from "./infrastructure/fake-ai-provider.ts";
import type { AiProvider } from "./application/ai-provider.port.ts";
import { FAKE_CLAUDE_CLI_PATH } from "./testing.ts";

// "Tool mẫu" (AC-14): gọi model chỉ qua AiProvider, không biết provider nào, không dùng core-translate.
async function review(provider: AiProvider, text: string): Promise<string> {
  const { output } = await provider.call({
    systemPrompt: "Đánh giá văn bản.",
    content: text,
    outputSchema: { type: "object", properties: { verdict: { type: "string" } }, required: ["verdict"] },
  });
  const verdict = (output as { verdict?: unknown } | null)?.verdict;
  if (typeof verdict !== "string") throw new Error("output sai schema");
  return verdict;
}

describe("tool mẫu qua AI core", () => {
  it("AC-14 cùng một hàm chạy với FakeAiProvider và ClaudeCliProvider", async () => {
    expect(await review(new FakeAiProvider({ script: [{ output: { verdict: "ok" } }] }), "x")).toBe("ok");
    const cli = new ClaudeCliProvider({
      command: process.execPath,
      args: [FAKE_CLAUDE_CLI_PATH, "--fake-output", '{"verdict":"ok"}'],
      timeoutSeconds: 30,
    });
    expect(await review(cli, "x")).toBe("ok");
  });
});
