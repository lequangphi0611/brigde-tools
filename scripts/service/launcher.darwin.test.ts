import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — module .mjs không có khai báo kiểu
import { runLauncher } from "./launcher.mjs";

const ID = "20261203-101500";
let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "launcher-mac-"));
  const app = path.join(root, "releases", ID, "apps", "app");
  mkdirSync(path.join(app, "web", "dist"), { recursive: true });
  mkdirSync(path.join(app, "src"), { recursive: true });
  writeFileSync(path.join(app, "web", "dist", "index.html"), "");
  writeFileSync(path.join(app, "src", "main.ts"), "");
  writeFileSync(path.join(root, "current.txt"), ID);
  writeFileSync(path.join(root, "service.json"), JSON.stringify({ port: 4317, nodePath: "N", taskName: "x", installedAt: "x", env: { PATH: "/opt/homebrew/bin:/usr/bin", APP_DATA_DIR: "/d" } }));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

async function spawnedEnv(platform: string, env: Record<string, string>) {
  let seen: Record<string, string> = {};
  const spawn = (_cmd: string, _args: string[], options: { env: Record<string, string> }) => {
    seen = options.env;
    const child = Object.assign(new EventEmitter(), { stderr: new PassThrough() });
    setImmediate(() => child.emit("close", 0));
    return child;
  };
  expect(await runLauncher({ installRoot: root, env, homedir: "/Users/an", platform, spawn })).toBe(0);
  return seen;
}

describe("launcher trên macOS (179)", () => {
  it("không bù APPDATA/LOCALAPPDATA; env của service.json thắng env của launchd", async () => {
    expect(await spawnedEnv("darwin", { HOME: "/Users/an", PATH: "/usr/bin:/bin" })).toEqual({ HOME: "/Users/an", PATH: "/opt/homebrew/bin:/usr/bin", APP_DATA_DIR: "/d", PORT: "4317" });
  });
  it("hệ khác vẫn bù như cũ", async () => {
    expect(await spawnedEnv("win32", {})).toHaveProperty("LOCALAPPDATA");
  });
});
