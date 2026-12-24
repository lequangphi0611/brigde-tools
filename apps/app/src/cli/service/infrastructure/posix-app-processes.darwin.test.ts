import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PosixAppProcesses } from "./posix-app-processes.ts";
import type { ProcessOutcome } from "./run-process.ts";

const ROOT = "/Users/an/Công cụ/bridge-tools";
const app = (root: string, node = "/usr/local/bin/node") => `${node} --import tsx ${root}/releases/20261203-101500/apps/app/src/main.ts`;

function withTable(stdout: string, options: { realpath?: (p: string) => string; outcome?: Partial<ProcessOutcome>; killError?: Record<number, string> } = {}) {
  const calls: Array<{ exe: string; args: readonly string[] }> = [];
  const killed: Array<[number, string]> = [];
  const processes = new PosixAppProcesses({
    run: async (exe, args) => {
      calls.push({ exe, args });
      return { code: 0, stdout, stderr: "", ...options.outcome };
    },
    realpath: options.realpath ?? ((p) => p),
    kill: (pid, signal) => {
      killed.push([pid, signal]);
      const code = options.killError?.[pid];
      if (code) throw Object.assign(new Error(code), { code });
    },
  });
  return { processes, calls, killed };
}

describe("PosixAppProcesses.find", () => {
  it("gọi ps với đủ dòng lệnh, locale UTF-8, không shell", async () => {
    const t = withTable("");
    expect(await t.processes.find(ROOT)).toEqual([]);
    expect(t.calls).toEqual([{ exe: "/usr/bin/env", args: ["LC_ALL=en_US.UTF-8", "/bin/ps", "-axww", "-o", "pid=,ppid=,command="] }]);
  });

  it("chỉ lấy node của app trong đúng thư mục cài", async () => {
    const table = [
      `    1     0 /sbin/launchd`,
      `   40     1 /usr/local/bin/node ${ROOT}/launcher.mjs`,
      `   41    40 ${app(ROOT, "/Users/an/node bản 22/bin/node")}`,
      `   50     1 ${app("/Users/an/khac")}`,
      `   51     1 ${app(`${ROOT}-cu`)}`,
      `   52     1 /usr/bin/vim ${ROOT}/releases/20261203-101500/apps/app/src/main.ts`,
      `   53     1 /usr/local/bin/node --import tsx ${ROOT}/releases/20261203-101500/apps/app/src/cli/service/main.ts stop`,
      `rác`,
      ``,
    ].join("\n");
    expect(await withTable(table).processes.find(`${ROOT}/`)).toEqual([41]);
  });

  it("khớp cả realpath của thư mục cài (symlink)", async () => {
    const t = withTable(`9 1 ${app("/Volumes/data/bt")}\n10 1 ${app(ROOT)}`, { realpath: () => "/Volumes/data/bt" });
    expect(await t.processes.find(ROOT)).toEqual([9, 10]);
  });

  it("không phân biệt hoa/thường (APFS)", async () => {
    expect(await withTable(`10 1 ${app(ROOT.toUpperCase())}`).processes.find(ROOT)).toEqual([10]);
  });

  it("thư mục không còn: vẫn tìm theo đường dẫn gốc", async () => {
    const realpath = () => {
      throw new Error("ENOENT");
    };
    expect(await withTable(`10 1 ${app(ROOT)}`, { realpath }).processes.find(ROOT)).toEqual([10]);
  });

  it("ps lỗi: mã ngắn", async () => {
    await expect(withTable("", { outcome: { code: 1 } }).processes.find(ROOT)).rejects.toMatchObject({ code: "process_find_1" });
    await expect(withTable("", { outcome: { code: null, failure: "timeout" } }).processes.find(ROOT)).rejects.toMatchObject({ code: "process_find_timeout" });
  });
});

describe("PosixAppProcesses.capture", () => {
  it("dừng process trong cây đã chụp còn sống, kể cả khi đã mồ côi; bỏ qua pid được cấp lại", async () => {
    const tables = ["10 1 app\n11 10 gh\n12 10 claude\n13 12 con\n20 1 khac", "12 1 claude\n13 1 process khac\n20 1 khac"];
    const killed: number[] = [];
    const processes = new PosixAppProcesses({ run: async () => ({ code: 0, stdout: tables.shift()!, stderr: "" }), kill: (pid) => void killed.push(pid) });
    const killLeftovers = await processes.capture([10]);
    expect(killed).toEqual([]);
    await killLeftovers();
    expect(killed).toEqual([12]);
  });
  it("không có app: không gọi ps", async () => {
    const t = withTable("");
    await (await t.processes.capture([]))();
    expect(t.calls).toEqual([]);
  });
});

describe("PosixAppProcesses.killTree", () => {
  const table = "10 1 app\n11 10 gh\n12 10 claude\n13 12 con\n20 1 khac\n21 20 khac";
  it("SIGKILL từ gốc xuống, chỉ cây của pid", async () => {
    const t = withTable(table);
    await t.processes.killTree(10);
    expect(t.killed).toEqual([10, 11, 12, 13].map((p) => [p, "SIGKILL"]));
    expect(t.calls).toHaveLength(1);
  });
  it("process đã chết thì bỏ qua", async () => {
    const t = withTable(table, { killError: { 10: "ESRCH", 12: "ESRCH" } });
    await t.processes.killTree(10);
    expect(t.killed.map(([p]) => p)).toEqual([10, 11, 12, 13]);
  });
  it("bị từ chối: dừng nốt phần còn lại rồi mới báo mã", async () => {
    const t = withTable(table, { killError: { 11: "EPERM" } });
    await expect(t.processes.killTree(10)).rejects.toMatchObject({ code: "kill_EPERM" });
    expect(t.killed.map(([p]) => p)).toEqual([10, 11, 12, 13]);
  });
});

describe.skipIf(process.platform === "win32")("PosixAppProcesses với ps và process thật", () => {
  const children: ChildProcess[] = [];
  const dirs: string[] = [];
  const pids: number[] = [];
  afterEach(() => {
    for (const c of children.splice(0)) c.kill("SIGKILL");
    for (const pid of pids.splice(0)) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // đã chết
      }
    }
    for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
  });
  /** Zombie (con đã chết chờ cha mồ côi được thu) tính là đã chết. */
  const alive = (pid: number) => {
    try {
      process.kill(pid, 0);
    } catch {
      return false;
    }
    if (process.platform !== "linux") return true;
    try {
      return !/^\d+ \(.*\) Z/s.test(fs.readFileSync(`/proc/${pid}/stat`, "utf8"));
    } catch {
      return false;
    }
  };

  it("tìm qua symlink, dừng cả con và cháu", async () => {
    const base = fs.mkdtempSync(path.join(fs.realpathSync(tmpdir()), "bt ps chữ Việt "));
    dirs.push(base);
    const real = path.join(base, "that");
    const link = path.join(base, "lien ket");
    const main = path.join(real, "releases", "20261203-101500", "apps", "app", "src", "main.ts");
    fs.mkdirSync(path.dirname(main), { recursive: true });
    fs.writeFileSync(main, "");
    fs.symlinkSync(real, link);
    const pidFile = path.join(base, "pids");
    // Dòng lệnh giống app (`--import tsx <main.ts>` nằm sau `--` nên node không nạp tsx); process này đẻ con, con đẻ cháu.
    const script = `
      const { spawn } = require("node:child_process");
      const fs = require("node:fs");
      const grandchild = "require('node:fs').appendFileSync(process.argv[1], process.pid + '\\\\n'); setInterval(() => {}, 1000)";
      const child = "const c = require('node:child_process').spawn(process.execPath, ['-e', process.argv[2], process.argv[1]]); require('node:fs').appendFileSync(process.argv[1], process.pid + '\\\\n'); setInterval(() => {}, 1000)";
      spawn(process.execPath, ["-e", child, ${JSON.stringify(pidFile)}, grandchild], { stdio: "ignore" });
      setInterval(() => {}, 1000);`;
    const parent = spawn(process.execPath, ["-e", script, "--", "--import", "tsx", main], { stdio: "ignore" });
    children.push(parent);
    const readPids = () => (fs.existsSync(pidFile) ? fs.readFileSync(pidFile, "utf8").split("\n").filter(Boolean).map(Number) : []);
    for (let i = 0; i < 100 && readPids().length < 2; i++) await new Promise((r) => setTimeout(r, 50));
    pids.push(...readPids());
    expect(pids).toHaveLength(2);

    const processes = new PosixAppProcesses({ locale: process.platform === "darwin" ? "en_US.UTF-8" : "C.UTF-8" });
    expect(await processes.find(link)).toEqual([parent.pid]);
    await processes.killTree(parent.pid!);
    for (let i = 0; i < 100 && [parent.pid!, ...pids].some(alive); i++) await new Promise((r) => setTimeout(r, 50));
    expect([parent.pid!, ...pids].filter(alive)).toEqual([]);
    expect(await processes.find(link)).toEqual([]);
  });
});
