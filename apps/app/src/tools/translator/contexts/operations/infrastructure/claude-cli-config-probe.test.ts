import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it, vi } from "vitest";
import { ClaudeCliConfigProbe } from "./claude-cli-config-probe.ts";

const REPO = fileURLToPath(new URL("../../../../../../../../", import.meta.url));
const FAKE = path.join(REPO, "packages/core-translate/src/infrastructure/claude-cli/testing/fake-claude-cli.mjs");
const base = path.join(REPO, "node_modules", ".cache");
mkdirSync(base, { recursive: true });
const root = mkdtempSync(path.join(base, "ghit-probe-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

let n = 0;
function configFile(content: unknown): string {
  const file = path.join(root, `c${++n}.json`);
  writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
  return file;
}
const valid = (args: string[], command = process.execPath) => ({ command, args: [FAKE, ...args] });

describe("ClaudeCliConfigProbe (AC-20)", () => {
  it("cấu hình đúng, --version thoát 0 → ok kèm phiên bản", async () => {
    const probe = new ClaudeCliConfigProbe(configFile(valid(["--fake-version", "2.1.0 (Claude Code)"])));
    expect(await probe.check()).toEqual({ status: "ok", version: "2.1.0 (Claude Code)" });
  });

  it("command không tồn tại → not_runnable not_found; exit ≠ 0 → process_failed", async () => {
    expect(await new ClaudeCliConfigProbe(configFile(valid([], path.join(root, "khong-co")))).check()).toEqual({ status: "not_runnable", reason: "not_found" });
    expect(await new ClaudeCliConfigProbe(configFile(valid(["--fake-mode", "fail"]))).check()).toEqual({ status: "not_runnable", reason: "process_failed" });
  });

  it("lỗi cấu hình (5 mã) → config_problem và không spawn", async () => {
    const spy = vi.fn();
    const cases: Array<[unknown, string, string | undefined]> = [
      [path.join(root, "khong-co.json"), "config_missing", undefined],
      ["{ không phải json", "config_not_json", undefined],
      [{ command: "x", args: [], timeoutSeconds: 1 }, "config_invalid", "timeoutSeconds"],
      [{ command: "x", args: ["-p"] }, "forbidden_flag", "args"],
    ];
    for (const [content, code, field] of cases) {
      const file = typeof content === "string" && content.endsWith("khong-co.json") ? content : configFile(content);
      const result = await new ClaudeCliConfigProbe(file, spy).check();
      expect(result).toEqual({ status: "config_problem", code, ...(field ? { field } : {}) });
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it("command_cmd_bat → config_problem (win32), không spawn", async () => {
    if (process.platform !== "win32") return; // kiểm theo nền tảng đã có trong cli-config.test.ts
    const spy = vi.fn();
    expect(await new ClaudeCliConfigProbe(configFile({ command: "C:\\x\\claude.cmd", args: [] }), spy).check()).toEqual({ status: "config_problem", code: "command_cmd_bat", field: "command" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("kết quả không chứa env hay stderr", async () => {
    const file = configFile({ ...valid(["--fake-mode", "fail"]), env: { SECRET_TOKEN: "s3cret" } });
    expect(JSON.stringify(await new ClaudeCliConfigProbe(file).check())).not.toMatch(/s3cret|fake:/);
  });
});
