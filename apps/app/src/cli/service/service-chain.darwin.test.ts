import fs from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { SqliteDatabaseBackup } from "../../shared/infrastructure/sqlite/sqlite-database-backup.ts";
import { DeployService, type DeployEnvironment } from "./deploy-service.ts";
import { servicePlatform } from "./domain/service-platform.ts";
import { HttpAppProbe } from "./infrastructure/http-app-probe.ts";
import { LaunchdTaskScheduler } from "./infrastructure/launchd-task-scheduler.ts";
import { MacUserFolders } from "./infrastructure/mac-user-folders.ts";
import { NodeDirLock } from "./infrastructure/node-dir-lock.ts";
import { NodeInstallFiles } from "./infrastructure/node-install-files.ts";
import { PnpmPackageManager } from "./infrastructure/pnpm-package-manager.ts";
import { PosixAppProcesses } from "./infrastructure/posix-app-processes.ts";
import { TarZipArchive } from "./infrastructure/tar-zip-archive.ts";
import { InstallService } from "./install-service.ts";
import { RestartService } from "./restart-service.ts";
import { RollbackService } from "./rollback-service.ts";
import { systemSleeper } from "./sleeper.port.ts";
import { StartService } from "./start-service.ts";
import { StatusService } from "./status-service.ts";
import { StopService } from "./stop-service.ts";
import { UninstallService } from "./uninstall-service.ts";

// Cả chuỗi của macOS chạy trên Linux (179 bước 10, 182 bước 5): use case, adapter, launcher, `ps`, HTTP, SQLite là thật;
// giả: launchctl (có chạy thật ProgramArguments của plist), tar, pnpm, và app (server HTTP nhỏ có một process con).
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FAKE_LAUNCHCTL = path.join(HERE, "infrastructure", "testing", "fake-launchctl.mjs");
const FAKE_TAR = path.join(HERE, "infrastructure", "testing", "fake-zip-tar.mjs");
const LAUNCHER = path.join(HERE, "..", "..", "..", "..", "..", "scripts", "service", "launcher.mjs");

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
async function survivors(pids: readonly number[]): Promise<number[]> {
  for (let i = 0; i < 100 && pids.some(alive); i++) await new Promise((resolve) => setTimeout(resolve, 50));
  return pids.filter(alive);
}

const MIGRATIONS = "apps/app/src/shared/infrastructure/sqlite/migrations";
/** Nội dung mã nguồn tối thiểu, dùng cho cả thư mục cài và zip. */
const SOURCE: Readonly<Record<string, string>> = {
  "package.json": "{}",
  "pnpm-lock.yaml": "",
  "apps/app/src/main.ts": "",
  "apps/app/src/cli/service/main.ts": "",
  [`${MIGRATIONS}/0001-a.sql`]: "",
  [`${MIGRATIONS}/0002-b.sql`]: "",
};

describe.skipIf(process.platform === "win32")("Chuỗi lệnh macOS trên thư mục tạm (179, 182)", () => {
  const cleanups: Array<() => void> = [];
  afterEach(() => {
    for (const f of cleanups.splice(0).reverse()) f();
  });

  /** Máy Mac giả trong thư mục tạm: home có Desktop và Downloads, mã nguồn để cài, node và pnpm giả. */
  async function makeMac() {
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
    return { base, home, root, dataDir, write, launcher, pnpm, started, jobPid, time, clock, processes, deps, stop, start, status, port, install, shortcut };
  }

  it("install → status → stop → start → restart → uninstall (179, AC-1, AC-3, AC-5)", { timeout: 60_000 }, async () => {
    const { home, root, dataDir, started, jobPid, processes, deps, stop, start, status, port, install, shortcut } = await makeMac();

    const installed = await install();
    expect(installed).toEqual({ lines: [expect.stringMatching(new RegExp(`^\\[service\\] OK install release=\\d{8}-\\d{6} port=${port}$`)), `[service] dir=${root}`], exitCode: 0 });
    const release = /release=(\S+)/.exec(installed.lines[0]!)![1]!;
    expect(fs.statSync(path.join(root, "service.json")).mode & 0o777).toBe(0o600);
    expect(fs.statSync(path.join(root, "bridge-tools")).mode & 0o777).toBe(0o755);
    expect(fs.readFileSync(path.join(root, "logs", "install.log"), "utf8")).toContain("pnpm install --frozen-lockfile");
    expect(fs.statSync(shortcut).mode & 0o777).toBe(0o755);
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
    expect(fs.existsSync(shortcut)).toBe(false);
    expect(fs.existsSync(path.join(root, "service.json"))).toBe(true);
    expect(fs.existsSync(path.join(dataDir, "config.json"))).toBe(true);
    expect(await survivors(started().flatMap((s) => [s.pid, s.child]))).toEqual([]);
    expect(await status()).toContain("task=missing app=down");
    expect(fs.readFileSync(path.join(root, "logs", "launchd.log"), "utf8")).toBe("");
  });

  it("install → deploy → rollback → deploy → deploy bản hỏng, tự rollback (182, AC-1)", { timeout: 90_000 }, async () => {
    const m = await makeMac();
    const db = path.join(m.dataDir, "app.db");
    const rows = () => {
      const open = new DatabaseSync(db);
      try {
        return [(open.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, ...open.prepare("SELECT ten FROM viec").all().map((r) => (r as { ten: string }).ten)];
      } finally {
        open.close();
      }
    };
    const seeded = new DatabaseSync(db);
    seeded.exec("CREATE TABLE viec (ten TEXT); INSERT INTO viec VALUES ('việc của An'); PRAGMA user_version = 2");
    seeded.close();

    const first = /release=(\S+)/.exec((await m.install()).lines[0]!)![1]!;
    // Như máy thật: pnpm chỉ thấy được qua PATH đã ghi lúc cài (thư mục tạm bị loại khỏi PATH nên thêm tay).
    const bin = path.join(m.base, "pnpm bin");
    m.write(path.join(bin, "pnpm"), `#!/bin/sh\nexec '${process.execPath}' '${m.pnpm}' "$@"\n`, 0o755);
    const serviceJson = path.join(m.root, "service.json");
    const config = JSON.parse(fs.readFileSync(serviceJson, "utf8")) as { env: Record<string, string> };
    config.env["PATH"] = `${bin}:${config.env["PATH"]}`;
    fs.writeFileSync(serviceJson, JSON.stringify(config));

    const lines: string[] = [];
    const out = (line: string) => void lines.push(line);
    const switchDeps = { ...m.deps, confirm: { ask: async () => true }, database: new SqliteDatabaseBackup(), dirLock: new NodeDirLock(m.clock), out };
    const packages = new PnpmPackageManager({ nodePath: process.execPath, pnpmPath: "", platform: "darwin" });
    const zip = new TarZipArchive({ executable: process.execPath, prefixArgs: [FAKE_TAR] });
    const environment: DeployEnvironment = { platform: "darwin", env: { PATH: "/usr/bin:/bin" }, homedir: m.home, tzOffsetMinutes: 0 };
    const deploy = async (name: string, extra: Record<string, string> = {}) => {
      m.time.offsetMs += 60_000;
      lines.length = 0;
      const file = path.join(m.home, "Downloads", name);
      const content = { ...SOURCE, "scripts/service/launcher.mjs": m.launcher, ten: name, ...extra };
      fs.writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries(content).map(([k, v]) => [`brigde-tools-0123abc/${k}`, v]))));
      fs.utimesSync(file, m.clock.now(), m.clock.now());
      return new DeployService({ ...switchDeps, packages, zip }).execute({ yes: false }, environment, m.root);
    };
    const current = () => fs.readFileSync(path.join(m.root, "current.txt"), "utf8").trim();
    const upOn = async (id: string) => expect(await m.status()).toContain(`task=running app=up release=${id} version=${id}`);
    const releases = () => fs.readdirSync(path.join(m.root, "releases")).sort();

    // Deploy: bản mới chạy, app cũ chết hẳn, dữ liệu còn nguyên, có bản sao.
    fs.rmSync(m.shortcut);
    expect([await deploy("brigde-tools-1.zip"), lines.at(-2)]).toEqual([0, expect.stringMatching(new RegExp(`^\\[deploy\\] OK release=\\d{8}-\\d{6} previous=${first}$`))]);
    const second = current();
    expect(second).not.toBe(first);
    await upOn(second);
    expect(m.started()).toHaveLength(2);
    expect(await survivors([m.started()[0]!.pid, m.started()[0]!.child])).toEqual([]);
    expect(rows()).toEqual([2, "việc của An"]);
    expect(fs.existsSync(lines.at(-1)!.replace("[deploy] backup=", ""))).toBe(true);
    expect(fs.existsSync(path.join(m.root, "releases", second, "config", "claude-cli.local.json"))).toBe(true);
    expect(fs.statSync(m.shortcut).mode & 0o777).toBe(0o755);
    // pnpm nhận proxy từ service.json dù phiên deploy không có.
    expect(fs.readFileSync(path.join(m.root, "logs", "install.log"), "utf8").match(/pnpm build proxy=http:\/\/proxy$/gm)).toHaveLength(1);

    // Rollback: về bản đầu, giữ DB.
    lines.length = 0;
    expect([await new RollbackService(switchDeps).execute({ yes: false }, environment, m.root), lines.at(-1)]).toEqual([0, `[rollback] OK release=${first} from=${second} db=kept`]);
    await upOn(first);
    expect(rows()).toEqual([2, "việc của An"]);

    // Bản hỏng đã nâng schema và ghi DB: tự rollback, DB về đúng như trước khi deploy.
    expect(await deploy("brigde-tools-2.zip")).toBe(0);
    const third = current();
    const kept = releases();
    expect([await deploy("brigde-tools-3.zip", { hong: "", [`${MIGRATIONS}/0003-c.sql`]: "" }), lines.at(-2)]).toEqual([1, "[deploy] FAIL step=health_check reason=version_mismatch rollback=ok"]);
    await upOn(third);
    expect(rows()).toEqual([2, "việc của An"]);
    expect(releases()).toEqual(kept);
    expect(await survivors(m.started().slice(0, -1).flatMap((s) => [s.pid, s.child]))).toEqual([]);

    expect((await new UninstallService(m.deps).execute(m.root)).exitCode).toBe(0);
    expect(fs.existsSync(m.shortcut)).toBe(false);
  });
});
