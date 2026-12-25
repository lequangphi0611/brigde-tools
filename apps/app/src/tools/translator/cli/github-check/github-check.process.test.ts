import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { contractFixture } from "../../shared/ports/testing/github-gateway.contract.ts";

// Spawn đúng lệnh người dùng gõ (`pnpm -s github-check`) với một `gh` giả đứng đầu PATH.
// Windows: bỏ qua có chủ đích. Shim `gh` phải là .cmd mà spawn không shell của adapter không chạy được; muốn chạy cần thêm
// cấu hình lệnh gh vào code production chỉ cho test. Cùng đường code đã được run-github-check.test.ts phủ trên mọi OS
// (dùng fake gh qua process.execPath + argsPrefix); trên máy Windows thật kiểm bằng chạy `github-check`.
const REPO = fileURLToPath(new URL("../../../../../../../", import.meta.url));
const FAKE = path.join(REPO, "apps/app/src/tools/translator/contexts/tracking/infrastructure/gh-cli/testing/fake-gh.mjs");
const base = path.join(REPO, "node_modules", ".cache");
mkdirSync(base, { recursive: true });
const root = mkdtempSync(path.join(base, "ghcheck-process-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe.skipIf(process.platform === "win32")("github-check ở mức process", () => {
  it("AC-13: stdout/stderr không chứa dữ liệu, dòng cuối đúng, exit code", { timeout: 60_000 }, () => {
    const bin = path.join(root, "bin");
    mkdirSync(bin);
    const shim = path.join(bin, "gh");
    writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${FAKE}" "$@"\n`);
    chmodSync(shim, 0o755);
    const fixture = path.join(root, "fixture.json");
    writeFileSync(fixture, JSON.stringify(contractFixture()));
    const run = (mode: string) =>
      spawnSync("pnpm", ["-s", "github-check", "--owner", "ZZOWNER", "--number", "3"], {
        cwd: REPO,
        env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env["PATH"]}`, GH_HOST: "ZZhost.example.test", FAKE_GH_FIXTURE: fixture, FAKE_GH_MODE: mode },
        encoding: "utf8",
      });
    const ok = run("ok");
    expect(ok.status, ok.stderr).toBe(0);
    expect(ok.stdout.trim().split("\n")).toHaveLength(1);
    expect(ok.stdout).toMatch(/^github-check OK host=GH_HOST items=8 issues=4 skipped=pr:2,draft:1,noaccess:1 closed=1 statusField=found /);
    const auth = run("auth");
    expect(auth.status).toBe(1);
    expect(auth.stdout).toBe("github-check FAIL github:not_authenticated\n");
    for (const r of [ok, auth]) expect(r.stdout + r.stderr).not.toMatch(/ZZ|acme/);
  });

  it("181 AC-6: không đặt GH_HOST: lệnh đọc ghHost từ config.json trong dataDir", { timeout: 60_000 }, () => {
    const bin = path.join(root, "bin-config");
    const dataDir = path.join(root, "data-config");
    mkdirSync(bin);
    mkdirSync(dataDir);
    writeFileSync(path.join(dataDir, "config.json"), JSON.stringify({ ghHost: "ZZconfig.example.test" }));
    const shim = path.join(bin, "gh");
    writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${FAKE}" "$@"\n`);
    chmodSync(shim, 0o755);
    const fixture = path.join(root, "fixture-config.json");
    writeFileSync(fixture, JSON.stringify(contractFixture()));
    const record = path.join(root, "record-config.jsonl");
    const env: NodeJS.ProcessEnv = { ...process.env, PATH: `${bin}${path.delimiter}${process.env["PATH"]}`, APP_DATA_DIR: dataDir, FAKE_GH_FIXTURE: fixture, FAKE_GH_MODE: "ok", FAKE_GH_RECORD: record };
    delete env["GH_HOST"];
    const r = spawnSync("pnpm", ["-s", "github-check", "--owner", "ZZOWNER", "--number", "3"], { cwd: REPO, env, encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0);
    const hosts = readFileSync(record, "utf8").trim().split("\n").map((l) => (JSON.parse(l) as { env: { GH_HOST?: string } }).env.GH_HOST);
    expect([...new Set(hosts)]).toEqual(["ZZconfig.example.test"]);
    expect(r.stdout + r.stderr).not.toMatch(/ZZ/);
  });

  it("110 AC-12: --assign-probe, phím Enter đi qua pnpm -s (stdin \"\\n\\n\"), ba dòng PROBE, exit 0", { timeout: 60_000 }, () => {
    const bin = path.join(root, "bin-probe");
    mkdirSync(bin);
    const shim = path.join(bin, "gh");
    writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${FAKE}" "$@"\n`);
    chmodSync(shim, 0o755);
    const fixture = path.join(root, "fixture-user.json");
    const base = contractFixture();
    writeFileSync(fixture, JSON.stringify({ ...base, project: { ...base.project, owner: "ZZOWNER", ownerType: "user" } }));
    const r = spawnSync("pnpm", ["-s", "github-check", "--owner", "ZZOWNER", "--owner-type", "user", "--number", "3", "--assign-probe"], {
      cwd: REPO,
      env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env["PATH"]}`, GH_HOST: "ZZhost.example.test", FAKE_GH_FIXTURE: fixture, FAKE_GH_MODE: "ok" },
      input: "\n\n",
      encoding: "utf8",
    });
    expect(r.status, r.stderr).toBe(0);
    const lines = r.stdout.trim().split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^github-check PROBE step=assign issues=4 open=3 /);
    expect(lines[1]).toMatch(/^github-check PROBE step=unassign /);
    expect(lines[2]).toBe("github-check PROBE RESULT assign=no_change unassign=no_change");
    expect(r.stderr).toMatch(/Bước 1\/2/);
    expect(r.stderr).toMatch(/Bước 2\/2/);
    expect(r.stdout + r.stderr).not.toMatch(/ZZ/);
  });

  it("053 AC-14: --sub-issues (ok, sub-issues-missing) và --sub-issue-probe với stdin \"\\n\\n\" qua pnpm -s", { timeout: 90_000 }, () => {
    const bin = path.join(root, "bin-sub");
    mkdirSync(bin);
    const shim = path.join(bin, "gh");
    writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${FAKE}" "$@"\n`);
    chmodSync(shim, 0o755);
    const fixture = path.join(root, "fixture-sub.json");
    const base = contractFixture();
    writeFileSync(fixture, JSON.stringify({ ...base, project: { ...base.project, owner: "ZZOWNER" }, subIssues: { I_open: ["I_closed", "I_gone"] } }));
    const spawn = (args: string[], mode: string, input?: string) =>
      spawnSync("pnpm", ["-s", "github-check", ...args], {
        cwd: REPO,
        env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env["PATH"]}`, GH_HOST: "ZZhost.example.test", FAKE_GH_FIXTURE: fixture, FAKE_GH_MODE: mode },
        encoding: "utf8",
        ...(input !== undefined ? { input } : {}),
      });
    const ok = spawn(["--sub-issues", "https://ZZhost.example.test/orgs/ZZOWNER/projects/3", "--repeat", "1"], "ok");
    expect(ok.status, ok.stderr).toBe(0);
    const lines = ok.stdout.trim().split("\n");
    expect(lines).toHaveLength(5);
    expect(lines[1]).toMatch(/^github-check SUBISSUES NATIVE OK issues=4 parents=1 children=2 listed=2 childOnBoard=1 childOffBoard=0 childNoAccess=1 /);
    expect(lines[4]).toMatch(/^github-check SUBISSUES COST OK rel=native runs=1 /);
    const missing = spawn(["--sub-issues", "https://ZZhost.example.test/orgs/ZZOWNER/projects/3"], "sub-issues-missing");
    expect(missing.status, missing.stderr).toBe(0);
    expect(missing.stdout.trim().split("\n").map((l) => l.split(" ").slice(0, 4).join(" "))).toEqual([
      "github-check SUBISSUES SCHEMA subIssues=no",
      "github-check SUBISSUES NATIVE ERR:field_missing",
      "github-check SUBISSUES TRACKED ERR:field_missing",
      "github-check SUBISSUES TASKLIST OK",
      "github-check SUBISSUES COST SKIP",
    ]);
    const probe = spawn(["--sub-issue-probe", "https://ZZhost.example.test/users/ZZOWNER/projects/3"], "ok", "\n\n");
    expect(probe.status, probe.stderr).toBe(0);
    const p = probe.stdout.trim().split("\n");
    expect(p).toHaveLength(3);
    expect(p[2]).toBe("github-check SUBPROBE RESULT add=no_change remove=no_change childAdd=no_change childRemove=no_change");
    expect(probe.stderr).toMatch(/Bước 1\/2/);
    for (const r of [ok, missing, probe]) expect(r.stdout + r.stderr).not.toMatch(/ZZ|acme/);
  });
});
