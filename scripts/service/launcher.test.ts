import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — module .mjs không có khai báo kiểu
import { isEntryPoint, runLauncher } from "./launcher.mjs";

const ID = "20261203-101500";
let root: string;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "launcher-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function install(opts: { service?: string | null; current?: string | null; dist?: boolean; main?: boolean; release?: boolean } = {}) {
  const { service = JSON.stringify({ port: 4317, nodePath: "N", taskName: "Bridge Tools", env: { GH_HOST: "h" }, installedAt: "x" }), current = `﻿${ID}\r\n`, dist = true, main = true, release = true } = opts;
  if (service !== null) writeFileSync(path.join(root, "service.json"), service);
  if (current !== null) writeFileSync(path.join(root, "current.txt"), current);
  const app = path.join(root, "releases", ID, "apps", "app");
  if (release) mkdirSync(app, { recursive: true });
  if (release && dist) {
    mkdirSync(path.join(app, "web", "dist"), { recursive: true });
    writeFileSync(path.join(app, "web", "dist", "index.html"), "<html/>");
  }
  if (release && main) {
    mkdirSync(path.join(app, "src"), { recursive: true });
    writeFileSync(path.join(app, "src", "main.ts"), "");
  }
}

function fakeSpawn(exitCode: number, stderr: string[] = []) {
  const calls: Array<{ cmd: string; args: string[]; opts: Record<string, unknown> }> = [];
  const spawn = (cmd: string, args: string[], opts: Record<string, unknown>) => {
    calls.push({ cmd, args, opts });
    const child = new EventEmitter() as EventEmitter & { stderr: PassThrough };
    child.stderr = new PassThrough();
    setImmediate(() => {
      for (const s of stderr) child.stderr.write(s);
      child.stderr.end();
      setImmediate(() => child.emit("close", exitCode));
    });
    return child;
  };
  return { spawn, calls };
}

const log = () => readFileSync(path.join(root, "logs", "service.log"), "utf8");
const NOW = () => new Date("2026-12-03T10:15:00Z");

describe("launcher: chạy release hiện hành (AC-13)", () => {
  it("spawn node --import tsx với cwd, env, windowsHide; ghi service.log; thoát cùng mã của app", async () => {
    install();
    const { spawn, calls } = fakeSpawn(2, ["lỗi 1\n", "lỗi 2\n"]);
    const code = await runLauncher({ installRoot: root, env: { PATH: "p", GH_HOST: "cũ" }, now: NOW, spawn });
    const app = path.join(root, "releases", ID, "apps", "app");
    expect(code).toBe(2);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.cmd).toBe("N");
    expect(calls[0]!.args).toEqual(["--import", "tsx", path.join(app, "src", "main.ts")]);
    expect(calls[0]!.opts["cwd"]).toBe(app);
    expect(calls[0]!.opts["windowsHide"]).toBe(true);
    expect(calls[0]!.opts["env"]).toMatchObject({ PATH: "p", PORT: "4317", GH_HOST: "h" });
    const text = log();
    expect(text).toContain("2026-12-03T10:15:00.000Z [launcher] START\n");
    expect(text).toContain(`[launcher] START release=${ID} port=4317\n`);
    expect(text).toContain("lỗi 1\nlỗi 2\n");
    expect(text.trimEnd().endsWith("[launcher] EXIT code=2")).toBe(true);
  });

  it("mã 0 của app: launcher thoát 0", async () => {
    install();
    expect(await runLauncher({ installRoot: root, env: {}, now: NOW, spawn: fakeSpawn(0).spawn })).toBe(0);
    expect(log()).toContain("[launcher] EXIT code=0");
  });

  it("service.log > 1 MiB được đổi thành .1 (ghi đè .1 cũ) trước khi ghi", async () => {
    install();
    mkdirSync(path.join(root, "logs"));
    writeFileSync(path.join(root, "logs", "service.log"), "x".repeat(1024 * 1024 + 1));
    writeFileSync(path.join(root, "logs", "service.log.1"), "cũ");
    await runLauncher({ installRoot: root, env: {}, now: NOW, spawn: fakeSpawn(0).spawn });
    expect(readFileSync(path.join(root, "logs", "service.log.1"), "utf8")).toBe("x".repeat(1024 * 1024 + 1));
    expect(log()).not.toContain("xxxx");
    expect(log()).toContain("[launcher] START");
  });

  it("service.log nhỏ được giữ và ghi tiếp", async () => {
    install();
    mkdirSync(path.join(root, "logs"));
    writeFileSync(path.join(root, "logs", "service.log"), "dòng cũ\n");
    await runLauncher({ installRoot: root, env: {}, now: NOW, spawn: fakeSpawn(0).spawn });
    expect(log().startsWith("dòng cũ\n")).toBe(true);
    expect(existsSync(path.join(root, "logs", "service.log.1"))).toBe(false);
  });
});

describe("launcher: từ chối release không chạy được (AC-14)", () => {
  const cases: Array<[string, Parameters<typeof install>[0], string]> = [
    ["service.json thiếu", { service: null }, "service_config"],
    ["service.json hỏng", { service: "{" }, "service_config"],
    ["service.json thiếu port", { service: JSON.stringify({ nodePath: "N", env: {} }) }, "service_config"],
    ["current.txt thiếu", { current: null }, "current_missing"],
    ["id lạ", { current: "..\\x" }, "release_invalid"],
    ["id rỗng", { current: "" }, "release_invalid"],
    ["thư mục release không có", { release: false }, "release_missing"],
    ["thiếu web/dist/index.html", { dist: false }, "build_missing"],
    ["thiếu main.ts", { main: false }, "build_missing"],
  ];
  it.each(cases)("%s: FAIL %s, không spawn, mã 3", async (_name, opts, reason) => {
    install(opts);
    const { spawn, calls } = fakeSpawn(0);
    const code = await runLauncher({ installRoot: root, env: {}, now: NOW, spawn });
    expect(code).toBe(3);
    expect(calls).toHaveLength(0);
    expect(log()).toContain(`[launcher] FAIL ${reason}\n`);
  });

  it("spawn ném lỗi: spawn_failed, mã 3", async () => {
    install();
    const spawn = () => {
      throw new Error("ENOENT");
    };
    expect(await runLauncher({ installRoot: root, env: {}, now: NOW, spawn })).toBe(3);
    expect(log()).toContain("[launcher] FAIL spawn_failed");
  });
});

describe("launcher: chạy như script (điểm vào)", () => {
  it("installRoot là thư mục chứa launcher.mjs; thiếu service.json thoát mã 3", async () => {
    const { copyFileSync } = await import("node:fs");
    const { spawnSync } = await import("node:child_process");
    copyFileSync(path.join(__dirname, "launcher.mjs"), path.join(root, "launcher.mjs"));
    const r = spawnSync(process.execPath, [path.join(root, "launcher.mjs")], { cwd: tmpdir() });
    expect(r.status).toBe(3);
    expect(log()).toContain("[launcher] FAIL service_config");
  });
});

describe("launcher: current.txt không xuống dòng, LF hoặc CRLF (đều đọc được)", () => {
  it.each([ID, `${ID}\n`, `${ID}\r\n`])("%j", async (current) => {
    install({ current });
    expect(await runLauncher({ installRoot: root, env: {}, now: NOW, spawn: fakeSpawn(0).spawn })).toBe(0);
  });
});

describe("launcher: bù APPDATA/LOCALAPPDATA (task thiếu env)", () => {
  it("thiếu -> lấy từ homedir; có sẵn -> giữ nguyên; service.env vẫn thắng", async () => {
    install();
    const a = fakeSpawn(0);
    await runLauncher({ installRoot: root, env: {}, homedir: "C:\\Users\\an", now: NOW, spawn: a.spawn });
    expect(a.calls[0]!.opts["env"]).toMatchObject({ APPDATA: "C:\\Users\\an\\AppData\\Roaming", LOCALAPPDATA: "C:\\Users\\an\\AppData\\Local" });
    const b = fakeSpawn(0);
    await runLauncher({ installRoot: root, env: { APPDATA: "D:\\ra", LOCALAPPDATA: "D:\\rl" }, homedir: "C:\\Users\\an", now: NOW, spawn: b.spawn });
    expect(b.calls[0]!.opts["env"]).toMatchObject({ APPDATA: "D:\\ra", LOCALAPPDATA: "D:\\rl" });
  });
});

describe("launcher: nhận diện điểm vào", () => {
  const url = "file:///tools/bt/launcher.mjs";
  it("Windows: không phân biệt hoa/thường", () => {
    const real = (p: string) => p;
    expect(isEntryPoint(url, "/TOOLS/BT/Launcher.mjs", "win32", real)).toBe(true);
  });
  it("so bằng realpath (junction/symlink)", () => {
    const real = (p: string) => (p.includes("link") ? "/real/launcher.mjs" : p);
    expect(isEntryPoint("file:///link/launcher.mjs", "/other/link/launcher.mjs", "linux", real)).toBe(true);
  });
  it("khác file hoặc không có argv1 -> false; Linux phân biệt hoa/thường", () => {
    const real = (p: string) => p;
    expect(isEntryPoint("file:///a/launcher.mjs", "/b/x.mjs", "linux", real)).toBe(false);
    expect(isEntryPoint("file:///a/Launcher.mjs", "/a/launcher.mjs", "linux", real)).toBe(false);
    expect(isEntryPoint("file:///a/launcher.mjs", undefined, "linux", real)).toBe(false);
  });
});
