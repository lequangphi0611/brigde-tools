import fs from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { systemClock } from "../../shared/ports/clock.port.ts";
import { servicePlatform } from "./domain/service-platform.ts";
import { HttpAppProbe } from "./infrastructure/http-app-probe.ts";
import { LaunchdTaskScheduler } from "./infrastructure/launchd-task-scheduler.ts";
import { NodeInstallFiles } from "./infrastructure/node-install-files.ts";
import { PnpmPackageManager } from "./infrastructure/pnpm-package-manager.ts";
import { PosixAppProcesses } from "./infrastructure/posix-app-processes.ts";
import { InstallService } from "./install-service.ts";
import { RestartService } from "./restart-service.ts";
import { systemSleeper } from "./sleeper.port.ts";
import { StartService } from "./start-service.ts";
import { StatusService } from "./status-service.ts";
import { StopService } from "./stop-service.ts";
import { UninstallService } from "./uninstall-service.ts";

// Cả chuỗi của macOS chạy trên Linux (179, bước 10): use case, adapter, launcher, `ps`, HTTP là thật;
// giả: launchctl (có chạy thật ProgramArguments của plist), pnpm, và app (server HTTP nhỏ có một process con).
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FAKE_LAUNCHCTL = path.join(HERE, "infrastructure", "testing", "fake-launchctl.mjs");
const LAUNCHER = path.join(HERE, "..", "..", "..", "..", "..", "scripts", "service", "launcher.mjs");

const FAKE_APP = `
const fs = require("node:fs"), path = require("node:path");
const { spawn } = require("node:child_process");
const release = path.resolve(process.cwd(), "..", "..");
const { version } = JSON.parse(fs.readFileSync(path.join(release, "build-info.json"), "utf8"));
// Như app thật: thoát khi nhận SIGTERM; process con thì lì với SIGTERM.
process.on("SIGTERM", () => process.exit(0));
const child = spawn(process.execPath, ["-e", "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)"], { stdio: "ignore" });
fs.appendFileSync(path.join(process.env.APP_DATA_DIR, "started.jsonl"), JSON.stringify({ pid: process.pid, child: child.pid, version, env: process.env }) + "\\n");
require("node:http").createServer((_q, r) => r.end(JSON.stringify({ app: "bridge-tools", build: { version } }))).listen(Number(process.env.PORT), "127.0.0.1");
`;
const FAKE_PNPM = `
const fs = require("node:fs");
if (process.argv[2] === "build") { fs.mkdirSync("apps/app/web/dist", { recursive: true }); fs.writeFileSync("apps/app/web/dist/index.html", "<html/>"); }
console.log("pnpm " + process.argv.slice(2).join(" "));
`;

interface Started {
  readonly pid: number;
  readonly child: number;
  readonly env: Record<string, string>;
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return process.platform !== "linux" || !/^\d+ \(.*\) Z/s.test(fs.readFileSync(`/proc/${pid}/stat`, "utf8"));
  } catch {
    return false;
  }
}

/** SIGKILL đã gửi nhưng nhân có thể thu process chậm vài ms: chờ tối đa 5 giây rồi trả các pid còn sống. */
async function survivors(pids: readonly number[]): Promise<number[]> {
  for (let i = 0; i < 100 && pids.some(alive); i++) await new Promise((resolve) => setTimeout(resolve, 50));
  return pids.filter(alive);
}

describe.skipIf(process.platform === "win32")("Chuỗi lệnh macOS trên thư mục tạm (179, AC-1, AC-3, AC-5)", () => {
  const cleanups: Array<() => void> = [];
  afterEach(() => {
    for (const f of cleanups.splice(0).reverse()) f();
  });

  it("install → status → stop → start → restart → uninstall", { timeout: 60_000 }, async () => {
    const base = fs.mkdtempSync(path.join(tmpdir(), "bt chuỗi & <mac> "));
    cleanups.push(() => fs.rmSync(base, { recursive: true, force: true }));
    const home = path.join(base, "home");
    const source = path.join(base, "nguon");
    const root = path.join(home, "bridge-tools");
    const dataDir = path.join(home, "data");
    const write = (file: string, text: string, mode?: number) => {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text, mode === undefined ? {} : { mode });
    };
    write(path.join(dataDir, "config.json"), '{"ghHost":"ghes.example"}');
    write(path.join(source, "package.json"), "{}");
    write(path.join(source, "node_modules", "x.js"), "");
    write(path.join(source, "apps", "app", "src", "main.ts"), "");
    write(path.join(source, "config", "claude-cli.local.json"), "{}");
    write(path.join(source, "scripts", "service", "launcher.mjs"), fs.readFileSync(LAUNCHER, "utf8"));
    const pnpm = path.join(base, "pnpm.cjs");
    write(pnpm, FAKE_PNPM);
    const fakeApp = path.join(base, "fake-app.cjs");
    write(fakeApp, FAKE_APP);
    // "node" của bản cài: `--import tsx <main.ts>` thì chạy app giả, còn lại là node thật.
    const node = path.join(base, "bin", "node");
    write(node, `#!/bin/sh\n[ "$1" = "--import" ] && exec '${process.execPath}' '${fakeApp}' "$@"\nexec '${process.execPath}' "$@"\n`, 0o755);

    const stateFile = path.join(base, "launchctl.json");
    write(stateFile, JSON.stringify({ session: true, loaded: false, running: false, disabled: false, runAtLoad: true, spawn: true }));
    process.env["FAKE_LAUNCHCTL_STATE"] = stateFile;
    cleanups.push(() => delete process.env["FAKE_LAUNCHCTL_STATE"]);
    const started = (): Started[] => {
      const file = path.join(dataDir, "started.jsonl");
      return fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Started) : [];
    };
    const jobPid = () => (JSON.parse(fs.readFileSync(stateFile, "utf8")) as { pid?: number }).pid;
    cleanups.push(() => {
      for (const pid of [jobPid(), ...started().flatMap((s) => [s.pid, s.child])]) if (pid !== undefined && alive(pid)) process.kill(pid, "SIGKILL");
    });

    const files = new NodeInstallFiles();
    const scheduler = new LaunchdTaskScheduler({ uid: 501, home, files, sleeper: systemSleeper, executable: process.execPath, prefixArgs: [FAKE_LAUNCHCTL] });
    const processes = new PosixAppProcesses({ locale: process.platform === "darwin" ? "en_US.UTF-8" : "C.UTF-8" });
    const folders = { desktop: async () => null, downloads: async () => null };
    const deps = { platform: servicePlatform("darwin")!, scheduler, processes, probe: new HttpAppProbe(), files, clock: systemClock, sleeper: systemSleeper, folders };
    const packages = new PnpmPackageManager({ nodePath: process.execPath, pnpmPath: pnpm, platform: "darwin" });
    const stop = new StopService(deps);
    const start = new StartService(deps);
    const status = async () => (await new StatusService(deps).execute(root)).lines[0]!;
    const port = await freePort();

    const installed = await new InstallService({ ...deps, packages }).execute(
      { port },
      { platform: "darwin", homedir: home, sourceDir: source, nodePath: node, user: "an", realpath: (p) => fs.realpathSync(p), env: { npm_execpath: pnpm, APP_DATA_DIR: dataDir, PATH: "/usr/bin:/bin", HTTPS_PROXY: "http://proxy", GH_TOKEN: "bi-mat" } },
    );
    expect(installed).toEqual({ lines: [expect.stringMatching(new RegExp(`^\\[service\\] OK install release=\\d{8}-\\d{6} port=${port}$`)), `[service] dir=${root}`], exitCode: 0 });
    const release = /release=(\S+)/.exec(installed.lines[0]!)![1]!;
    expect(fs.statSync(path.join(root, "service.json")).mode & 0o777).toBe(0o600);
    expect(fs.statSync(path.join(root, "bridge-tools")).mode & 0o777).toBe(0o755);
    expect(fs.readFileSync(path.join(root, "logs", "install.log"), "utf8")).toContain("pnpm install --frozen-lockfile");
    // RunAtLoad đã chạy app: chỉ một app.
    expect(started()).toHaveLength(1);
    const first = started()[0]!;
    expect(await processes.find(root)).toEqual([first.pid]);
    expect(first.env).toMatchObject({ APP_DATA_DIR: dataDir, HTTPS_PROXY: "http://proxy", PORT: String(port) });
    expect(first.env["PATH"]!.split(":")).toContain("/opt/homebrew/bin");
    expect(first.env).not.toHaveProperty("GH_TOKEN");
    expect(await status()).toBe(`[service] STATUS task=running app=up release=${release} version=${release} port=${port} last_run=unknown last_result=none`);

    // Dừng: launcher, app và process con của app đều chết; LaunchAgent vẫn nạp.
    const launcherPid = jobPid()!;
    expect(await stop.execute(root)).toEqual({ lines: ["[service] OK stop"], exitCode: 0 });
    expect(await survivors([launcherPid, first.pid, first.child])).toEqual([]);
    expect(await status()).toContain("task=ready app=down");
    expect(await stop.execute(root)).toEqual({ lines: ["[service] OK stop already_stopped"], exitCode: 0 });

    expect(await start.execute(root)).toEqual({ lines: [`[service] OK start release=${release} port=${port}`], exitCode: 0 });
    expect(await start.execute(root)).toEqual({ lines: ["[service] OK start already_running"], exitCode: 0 });
    expect(started()).toHaveLength(2);

    expect(await new RestartService(stop, start).execute(root)).toEqual({ lines: ["[service] OK stop", `[service] OK start release=${release} port=${port}`], exitCode: 0 });
    expect(started()).toHaveLength(3);

    expect(await new UninstallService(deps).execute(root)).toEqual({ lines: ["[service] OK uninstall", `[service] dir=${root}`, "[service] WARN remove_dir_manually"], exitCode: 0 });
    expect(fs.existsSync(path.join(home, "Library", "LaunchAgents", "local.bridge-tools.plist"))).toBe(false);
    expect(fs.existsSync(path.join(root, "service.json"))).toBe(true);
    expect(fs.existsSync(path.join(dataDir, "config.json"))).toBe(true);
    expect(await survivors(started().flatMap((s) => [s.pid, s.child]))).toEqual([]);
    expect(await status()).toContain("task=missing app=down");
    expect(fs.readFileSync(path.join(root, "logs", "launchd.log"), "utf8")).toBe("");
  });
});
