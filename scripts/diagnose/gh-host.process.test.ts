import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

// 181 AC-6: chạy script diagnose thật với một `gh` giả đứng đầu PATH. Windows: bỏ qua (shim `gh` phải là .cmd mà spawn không shell
// không chạy được); quy tắc chọn máy chủ được checks.test.ts phủ trên mọi OS.
const SCRIPT = fileURLToPath(new URL("./index.mjs", import.meta.url));
const root = mkdtempSync(path.join(tmpdir(), "diagnose-gh-host-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe.skipIf(process.platform === "win32")("diagnose: máy chủ GitHub từ config.json (181)", () => {
  const record = path.join(root, "gh.log");
  writeFileSync(path.join(root, "gh"), `#!/bin/sh\necho "$1 $2 $GH_HOST" >> "${record}"\necho "gh version 0.0.0"\n`);
  chmodSync(path.join(root, "gh"), 0o755);

  const run = (extra: Record<string, string>) => {
    const env: NodeJS.ProcessEnv = { ...process.env, PATH: `${root}${path.delimiter}${process.env["PATH"]}`, APP_DATA_DIR: root, ...extra };
    if (!("GH_HOST" in extra)) delete env["GH_HOST"];
    rmSync(record, { force: true });
    const r = spawnSync(process.execPath, [SCRIPT, "--skip-claude", "--skip-ai"], { env, encoding: "utf8" });
    const calls = readFileSync(record, "utf8").trim().split("\n").filter((l) => !l.startsWith("--version"));
    return { out: r.stdout + r.stderr, calls };
  };

  it("không đặt GH_HOST: mọi lần gọi gh nhận ghHost của config.json, không in tên máy chủ", { timeout: 60_000 }, () => {
    writeFileSync(path.join(root, "config.json"), JSON.stringify({ ghHost: "zzconfig.example.test" }));
    const r = run({});
    expect(r.calls.length).toBeGreaterThan(0);
    for (const l of r.calls) expect(l.split(" ").at(-1)).toBe("zzconfig.example.test");
    expect(r.out).toMatch(/GH_HOST\s+OK\s+đã đặt \(GHES\), từ config\.json/);
    expect(r.out).not.toContain("zzconfig");
  });

  it("GH_HOST trong phiên thắng", { timeout: 60_000 }, () => {
    writeFileSync(path.join(root, "config.json"), JSON.stringify({ ghHost: "zzconfig.example.test" }));
    const r = run({ GH_HOST: "zzenv.example.test" });
    for (const l of r.calls) expect(l.split(" ").at(-1)).toBe("zzenv.example.test");
    expect(r.out).not.toContain("zzenv");
  });
});
