import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

// Spawn đúng lệnh người dùng gõ (`pnpm -s translate-parity …`) từ một thư mục ngoài apps/app: script gốc trỏ tới main.ts.
const REPO = fileURLToPath(new URL("../../../../../../../", import.meta.url));
const base = path.join(REPO, "node_modules", ".cache");
mkdirSync(base, { recursive: true });
const root = mkdtempSync(path.join(base, "ghit-parity-process-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const run = (args: string[]) => {
  const r = spawnSync("pnpm", ["-s", "translate-parity", ...args], {
    cwd: root,
    env: { ...process.env, APP_DATA_DIR: path.join(root, "data") },
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
};

describe("pnpm -s translate-parity (070)", () => {
  it("--help: cách dùng ra stdout, exit 0", () => {
    const r = run(["--help"]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("translate-parity <thư mục mẫu>");
  });

  it("thư mục mẫu tương đối theo INIT_CWD không có → một dòng FAIL samples_not_found, exit 2, không tạo dataDir", () => {
    const r = run(["no-such-samples"]);
    expect(r.code).toBe(2);
    expect(r.out).toBe("translate-parity FAIL samples_not_found\n");
    expect(existsSync(path.join(root, "data"))).toBe(false);
  });
});
