import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TranslationFailure } from "../../application/translation-failure.ts";
import { claudeCliEngineVersion } from "./claude-cli-engine-version.ts";
import { CLAUDE_CLI_PROMPT_VERSION } from "./translation-prompt.ts";

describe("claudeCliEngineVersion", () => {
  let dir: string;
  let path: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "engine-version-"));
    path = join(dir, "claude-cli.json");
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));
  const write = (args: string[]) => writeFile(path, JSON.stringify({ command: "/usr/bin/node", args }));

  it("AC-6 trả promptVersion + configuredModel, đọc lại cấu hình mỗi lần gọi", async () => {
    await write(["--model", "sonnet"]);
    await expect(claudeCliEngineVersion(path)).resolves.toEqual({ promptVersion: CLAUDE_CLI_PROMPT_VERSION, configuredModel: "sonnet" });
    await write(["--model=opus"]);
    await expect(claudeCliEngineVersion(path)).resolves.toEqual({ promptVersion: CLAUDE_CLI_PROMPT_VERSION, configuredModel: "opus" });
    await write([]);
    await expect(claudeCliEngineVersion(path)).resolves.toMatchObject({ configuredModel: "" });
  });

  it("AC-6 file thiếu/sai ném TranslationFailure(not_configured)", async () => {
    await expect(claudeCliEngineVersion(join(dir, "none.json"))).rejects.toMatchObject({ name: "TranslationFailure", reason: "not_configured" });
    await writeFile(path, "{ not json");
    await expect(claudeCliEngineVersion(path)).rejects.toBeInstanceOf(TranslationFailure);
    await writeFile(path, JSON.stringify({ command: "" }));
    await expect(claudeCliEngineVersion(path)).rejects.toMatchObject({ reason: "not_configured" });
  });
});

describe("mã lỗi cấu hình (003b)", () => {
  let d: string;
  beforeEach(async () => {
    d = await mkdtemp(join(tmpdir(), "ghit-cfgcode-"));
  });
  afterEach(() => rm(d, { recursive: true, force: true }));

  it("claudeCliEngineVersion ném not_configured mang mã và trường", async () => {
    await writeFile(join(d, "c.json"), JSON.stringify({ command: "claude", timeoutSeconds: 3000 }));
    await expect(claudeCliEngineVersion(join(d, "c.json"))).rejects.toMatchObject({
      reason: "not_configured",
      detail: "config_invalid",
      field: "timeoutSeconds",
    });
  });
});
