import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CLAUDE_CLI_PROMPT_VERSION, cacheKeyString, claudeCliEngineVersion, extractConfiguredModel, translationCacheKey, type EngineVersion } from "@app/core-translate";
import { apiEngineVersion } from "./engine-version.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function cliConfigFile(args: string[]): string {
  const d = mkdtempSync(path.join(tmpdir(), "ev-071-"));
  dirs.push(d);
  const p = path.join(d, "cli.json");
  writeFileSync(p, JSON.stringify({ command: process.execPath, args }));
  return p;
}

const keyOf = (text: string, engine: EngineVersion) =>
  cacheKeyString(translationCacheKey(text, { from: "ja", to: "vi" }, [], engine));

describe("071 AC-13 EngineVersion theo provider + model", () => {
  it("claude-cli giữ đúng giá trị hôm nay: { claude-cli/p1, extractConfiguredModel(args) }", async () => {
    for (const args of [[], ["--model", "corp/Opus"], ["--model", "a", "--model", "b"]]) {
      expect(await claudeCliEngineVersion(cliConfigFile(args))).toEqual({ promptVersion: "claude-cli/p1", configuredModel: extractConfiguredModel(args) });
    }
    expect(CLAUDE_CLI_PROMPT_VERSION).toBe("claude-cli/p1");
  });

  it("apiEngineVersion(model) = { claude-cli/p1, anthropic-api:<model> }", () => {
    expect(apiEngineVersion("corp/Fast")).toEqual({ promptVersion: "claude-cli/p1", configuredModel: "anthropic-api:corp/Fast" });
  });

  it("cacheKeyString cùng text: khác giữa claude-cli và anthropic-api, khác giữa hai model API, bằng nhau khi cùng provider + model", async () => {
    const text = "ログイン画面が崩れる";
    const cliDefault = await claudeCliEngineVersion(cliConfigFile([]));
    const cliModel = await claudeCliEngineVersion(cliConfigFile(["--model", "team-default"]));
    expect(keyOf(text, cliDefault)).not.toBe(keyOf(text, apiEngineVersion("team-default")));
    expect(keyOf(text, cliModel)).not.toBe(keyOf(text, apiEngineVersion("team-default")));
    expect(keyOf(text, apiEngineVersion("team-default"))).not.toBe(keyOf(text, apiEngineVersion("team-other")));
    expect(keyOf(text, apiEngineVersion("team-default"))).toBe(keyOf(text, apiEngineVersion("team-default")));
    expect(keyOf(text, cliModel)).toBe(keyOf(text, await claudeCliEngineVersion(cliConfigFile(["--model", "team-default"]))));
  });
});
