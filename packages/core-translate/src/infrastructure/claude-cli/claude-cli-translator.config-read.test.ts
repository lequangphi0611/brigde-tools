import { FAKE_CLAUDE_CLI_PATH } from "@app/ai-core/testing";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

const reads: string[] = [];
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    readFile: ((path: unknown, ...rest: unknown[]) => {
      reads.push(String(path));
      return (actual.readFile as (...a: unknown[]) => unknown)(path, ...rest);
    }) as typeof actual.readFile,
  };
});

const { ClaudeCliTranslator } = await import("./claude-cli-translator.ts");

describe("ClaudeCliTranslator đọc cấu hình", () => {
  it("AC-7 mỗi translate đọc file cấu hình đúng một lần dù chia nhiều lô", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ghit-cfg-once-"));
    const configPath = join(dir, "claude-cli.json");
    writeFileSync(configPath, JSON.stringify({ command: process.execPath, args: [FAKE_CLAUDE_CLI_PATH], timeoutSeconds: 30, maxInputChars: 200 }));
    const translator = new ClaudeCliTranslator(configPath);
    const segments = ["a", "b", "c"].map((id) => ({ id, text: `こんにちは${id.repeat(60)}` }));
    const request = { direction: { from: "ja", to: "vi" } as const, segments, context: { glossary: [] } };

    const first = await translator.translate(request);
    expect(first.segments).toHaveLength(3);
    expect(reads.filter((p) => p === configPath)).toHaveLength(1);
    await translator.translate(request);
    expect(reads.filter((p) => p === configPath)).toHaveLength(2);
  });
});
