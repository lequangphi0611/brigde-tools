import fs from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { servicePlatform } from "../domain/service-platform.ts";
import { HttpAppProbe } from "../infrastructure/http-app-probe.ts";
import { LaunchdTaskScheduler } from "../infrastructure/launchd-task-scheduler.ts";
import { MacUserFolders } from "../infrastructure/mac-user-folders.ts";
import { NodeInstallFiles } from "../infrastructure/node-install-files.ts";
import { PnpmPackageManager } from "../infrastructure/pnpm-package-manager.ts";
import { PosixAppProcesses } from "../infrastructure/posix-app-processes.ts";
import { InstallService } from "../install-service.ts";
import { systemSleeper } from "../sleeper.port.ts";
import { StartService } from "../start-service.ts";
import { StatusService } from "../status-service.ts";
import { StopService } from "../stop-service.ts";

// Máy Mac giả để chạy cả chuỗi lệnh của macOS trên Linux (179 bước 10, 182 bước 5, 180 bước 5): use case, adapter, launcher, `ps`, HTTP, SQLite là thật;
// giả: launchctl (có chạy thật ProgramArguments của plist), tar, pnpm, và app (server HTTP nhỏ có một process con).
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FAKE_LAUNCHCTL = path.join(HERE, "..", "infrastructure", "testing", "fake-launchctl.mjs");
const LAUNCHER = path.join(HERE, "..", "..", "..", "..", "..", "..", "scripts", "service", "launcher.mjs");

const FAKE_APP = `
const fs = require("node:fs"), path = require("node:path");
const { spawn } = require("node:child_process");
const release = path.resolve(process.cwd(), "..", "..");
let { version } = JSON.parse(fs.readFileSync(path.join(release, "build-info.json"), "utf8"));
// Bản hỏng (182): đã nâng schema và ghi DB, rồi báo sai phiên bản nên không qua health_check.
if (fs.existsSync(path.join(release, "hong"))) {
  const db = new (require("node:sqlite").DatabaseSync)(path.join(process.env.APP_DATA_DIR, "app.db"));
  db.exec("PRAGMA journal_mode = WAL; INSERT INTO viec VALUES ('ghi bởi bản hỏng'); PRAGMA user_version = 3");
  version = "sai";
}
// Như app thật: thoát khi nhận SIGTERM; process con thì lì với SIGTERM.
process.on("SIGTERM", () => process.exit(0));
const child = spawn(process.execPath, ["-e", "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)"], { stdio: "ignore" });
fs.appendFileSync(path.join(process.env.APP_DATA_DIR, "started.jsonl"), JSON.stringify({ pid: process.pid, child: child.pid, version, env: process.env }) + "\\n");
require("node:http").createServer((_q, r) => r.end(JSON.stringify({ app: "bridge-tools", build: { version } }))).listen(Number(process.env.PORT), "127.0.0.1");
`;
const FAKE_PNPM = `
const fs = require("node:fs");
if (process.argv[2] === "build") { fs.mkdirSync("apps/app/web/dist", { recursive: true }); fs.writeFileSync("apps/app/web/dist/index.html", "<html/>"); }
console.log("pnpm " + process.argv.slice(2).join(" ") + " proxy=" + process.env.HTTPS_PROXY);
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
export async function survivors(pids: readonly number[]): Promise<number[]> {
  for (let i = 0; i < 100 && pids.some(alive); i++) await new Promise((resolve) => setTimeout(resolve, 50));
  return pids.filter(alive);
}

export const MIGRATIONS = "apps/app/src/shared/infrastructure/sqlite/migrations";
/** Nội dung mã nguồn tối thiểu, dùng cho cả thư mục cài và zip. */
export const SOURCE: Readonly<Record<string, string>> = {
  "package.json": "{}",
  "pnpm-lock.yaml": "",
  "apps/app/src/main.ts": "",
  "apps/app/src/cli/service/main.ts": "",
  [`${MIGRATIONS}/0001-a.sql`]: "",
  [`${MIGRATIONS}/0002-b.sql`]: "",
};

/** Máy Mac giả trong thư mục tạm: home có Desktop và Downloads, mã nguồn để cài, node và pnpm giả. Người gọi chạy `cleanups` theo thứ tự ngược. */
export async function makeMac(cleanups: Array<() => void>) {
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
  const launcher = fs.readFileSync(LAUNCHER, "utf8");
  for (const dir of ["Desktop", "Downloads"]) fs.mkdirSync(path.join(home, dir), { recursive: true });
  write(path.join(dataDir, "config.json"), '{"ghHost":"ghes.example"}');
  for (const [name, text] of Object.entries(SOURCE)) write(path.join(source, name), text);
  write(path.join(source, "node_modules", "x.js"), "");
  write(path.join(source, "config", "claude-cli.local.json"), "{}");
  write(path.join(source, "scripts", "service", "launcher.mjs"), launcher);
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

  // Id của release theo giây: mỗi lần deploy đẩy đồng hồ tới một phút.
  const time = { offsetMs: 0 };
  const clock = { now: () => new Date(Date.now() + time.offsetMs) };
  const files = new NodeInstallFiles();
  const scheduler = new LaunchdTaskScheduler({ uid: 501, home, files, sleeper: systemSleeper, executable: process.execPath, prefixArgs: [FAKE_LAUNCHCTL] });
  const processes = new PosixAppProcesses({ locale: process.platform === "darwin" ? "en_US.UTF-8" : "C.UTF-8" });
  const deps = { platform: servicePlatform("darwin")!, scheduler, processes, probe: new HttpAppProbe(), files, clock, sleeper: systemSleeper, folders: new MacUserFolders(home, files) };
  const stop = new StopService(deps);
  const start = new StartService(deps);
  const status = async () => (await new StatusService(deps).execute(root)).lines[0]!;
  const port = await freePort();
  const install = () =>
    new InstallService({ ...deps, packages: new PnpmPackageManager({ nodePath: process.execPath, pnpmPath: pnpm, platform: "darwin" }) }).execute(
      { port },
      { platform: "darwin", homedir: home, sourceDir: source, nodePath: node, user: "an", realpath: (p) => fs.realpathSync(p), env: { npm_execpath: pnpm, APP_DATA_DIR: dataDir, PATH: "/usr/bin:/bin", HTTPS_PROXY: "http://proxy", GH_TOKEN: "bi-mat" } },
    );
  const shortcut = path.join(home, "Desktop", "Deploy Bridge Tools.command");
  return { base, home, root, dataDir, write, launcher, pnpm, node, started, jobPid, time, clock, processes, deps, stop, start, status, port, install, shortcut };
}
