import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "setup-mac.sh");

describe.skipIf(process.platform === "win32")("setup-mac.sh (180, AC-1)", () => {
  let base: string;
  let pkg: string;
  let bin: string;
  const calls = () => (existsSync(join(base, "calls")) ? readFileSync(join(base, "calls"), "utf8").trim().split("\n") : []);
  const tool = (name: string, body: string) => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  const run = (env: Record<string, string> = {}) => {
    const r = spawnSync("/bin/sh", [join(pkg, "setup-mac.sh")], { cwd: "/", env: { PATH: bin, HOME: base, ...env }, encoding: "utf8" });
    return { status: r.status, lines: r.stdout.trim().split("\n"), stderr: r.stderr };
  };

  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), "bt setup "));
    pkg = join(base, "bridge-tools-move-20270102-030405");
    bin = join(base, "bin");
    mkdirSync(join(pkg, "source"), { recursive: true });
    mkdirSync(bin);
    copyFileSync(SCRIPT, join(pkg, "setup-mac.sh"));
    writeFileSync(join(pkg, "manifest.json"), "{}");
    writeFileSync(join(pkg, "source", "package.json"), "{}");
    symlinkSync(spawnSync("/bin/sh", ["-c", "command -v dirname"], { encoding: "utf8" }).stdout.trim(), join(bin, "dirname"));
    tool("uname", "echo Darwin");
    symlinkSync(process.execPath, join(bin, "node"));
    // Ghi lại đối số, thư mục và GH_HOST; PNPM_FAIL giả lỗi mạng.
    tool("pnpm", `echo "$* cwd=$PWD host=\${GH_HOST-none}" >> '${join(base, "calls")}'\n[ "$1" = install ] && [ -n "$PNPM_FAIL" ] && exit 1\n[ "$2" = service ] && exit 7\nexit 0`);
    tool("gh", "exit 0");
    tool("claude", "exit 0");
  });
  afterEach(() => rmSync(base, { recursive: true, force: true }));

  it("đủ công cụ: cài phụ thuộc rồi chạy restore trong source, bỏ GH_HOST, trả mã thoát của restore", () => {
    const r = run({ GH_HOST: "cua-phien.example" });
    expect(r).toMatchObject({ status: 7, lines: ["[restore] STEP pnpm_install"], stderr: "" });
    const cwd = join(pkg, "source");
    expect(calls()).toEqual([`install --frozen-lockfile cwd=${cwd} host=none`, `-s service restore cwd=${cwd} host=none`]);
  });

  it("thiếu nhiều công cụ: liệt kê hết trong một lần kèm lệnh cài, mã 2, chưa chạy gì", () => {
    for (const name of ["node", "pnpm", "gh", "claude"]) rmSync(join(bin, name));
    const r = run();
    expect(r.status).toBe(2);
    expect(r.lines.slice(0, 5)).toEqual(["[restore] FAIL tools_missing", "[restore] node: chưa có, cần 22.13 trở lên", "[restore] pnpm: chưa có", "[restore] gh: chưa có", "[restore] có Homebrew thì chạy: brew install node pnpm gh"]);
    expect(readdirSync(pkg).sort()).toEqual(["manifest.json", "setup-mac.sh", "source"]);
    expect(calls()).toEqual([]);
  });

  it.each([
    ["22.12.9", 2],
    ["20.19.0", 2],
    ["22.13.0", 7],
    ["24.0.0", 7],
  ])("node %s → mã %i", (version, status) => {
    rmSync(join(bin, "node"));
    tool("node", `[ "$1" = -v ] && { echo v${version}; exit 0; }\nexec '${process.execPath}' -e 'Object.defineProperty(process, "versions", { value: { node: "${version}" } }); eval(process.argv[1])' "$2"`);
    const r = run();
    expect(r.status).toBe(status);
    if (status === 2) expect(r.lines).toEqual(expect.arrayContaining([`[restore] node: đang có v${version}, cần 22.13 trở lên`, "[restore] có Homebrew thì chạy: brew install node"]));
  });

  it("thiếu claude chỉ là cảnh báo", () => {
    rmSync(join(bin, "claude"));
    const r = run();
    expect(r.status).toBe(7);
    expect(r.lines[0]).toBe("[restore] WARN claude_missing");
  });

  it("cài phụ thuộc lỗi: dừng, không chạy restore", () => {
    const r = run({ PNPM_FAIL: "1" });
    expect(r.status).toBe(1);
    expect(r.lines).toContain("[restore] FAIL step=pnpm_install");
    expect(calls()).toHaveLength(1);
  });

  it("không phải macOS, hoặc không nằm trong gói: dừng ngay", () => {
    rmSync(join(pkg, "manifest.json"));
    expect(run()).toMatchObject({ status: 2, lines: ["[restore] FAIL not_in_package"] });
    tool("uname", "echo Linux");
    expect(run()).toMatchObject({ status: 2, lines: ["[restore] FAIL unsupported_platform"] });
    expect(calls()).toEqual([]);
  });
});
