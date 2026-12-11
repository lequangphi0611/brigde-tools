import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** Chạy `main.ts` thật như tiến trình con (không TTY, không mạng): chỉ các đường dừng trước mọi request. */
const MAIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "main.ts");
const REPO = path.resolve(path.dirname(MAIN), "../../../../..");
const KEY = "sk-admin-SECRET-123";

function run(args: string[], env: Record<string, string>) {
  return spawnSync(process.execPath, ["--import", "tsx", MAIN, ...args], {
    cwd: REPO,
    env: { PATH: process.env["PATH"] ?? "", ...env },
    input: "",
    encoding: "utf8",
    timeout: 30_000,
  });
}

describe("litellm-check (tiến trình thật)", () => {
  it("cờ lạ/--token -> USAGE ra stderr, dòng cuối FAIL usage, exit 2, không lộ key", () => {
    const r = run(["--token", KEY], {});
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("Cach dung");
    expect(r.stdout.trim().split("\n").at(-1)).toBe("litellm-check FAIL usage");
    expect(r.stdout + r.stderr).not.toContain(KEY);
  });
  it("thiếu key -> FAIL token_unset exit 2", () => {
    const r = run([], { LITELLM_CHECK_BASE_URL: "https://litellm.noibo.example" });
    expect(r.status).toBe(2);
    expect(r.stdout.trim()).toBe("litellm-check FAIL token_unset");
  });
  it("--help -> exit 0", () => {
    const r = run(["--help"], {});
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Cach dung");
  });
});
