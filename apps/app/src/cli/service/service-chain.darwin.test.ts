import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { SqliteDatabaseBackup } from "../../shared/infrastructure/sqlite/sqlite-database-backup.ts";
import { DeployService, type DeployEnvironment } from "./deploy-service.ts";
import { NodeDirLock } from "./infrastructure/node-dir-lock.ts";
import { PnpmPackageManager } from "./infrastructure/pnpm-package-manager.ts";
import { TarZipArchive } from "./infrastructure/tar-zip-archive.ts";
import { RestartService } from "./restart-service.ts";
import { RollbackService } from "./rollback-service.ts";
import { makeMac, MIGRATIONS, SOURCE, survivors } from "./testing/fake-mac.ts";
import { UninstallService } from "./uninstall-service.ts";

const FAKE_TAR = path.join(path.dirname(fileURLToPath(import.meta.url)), "infrastructure", "testing", "fake-zip-tar.mjs");

describe.skipIf(process.platform === "win32")("Chuỗi lệnh macOS trên thư mục tạm (179, 182)", () => {
  const cleanups: Array<() => void> = [];
  afterEach(() => {
    for (const f of cleanups.splice(0).reverse()) f();
  });

  it("install → status → stop → start → restart → uninstall (179, AC-1, AC-3, AC-5)", { timeout: 60_000 }, async () => {
    const { home, root, dataDir, started, jobPid, processes, deps, stop, start, status, port, install, shortcut } = await makeMac(cleanups);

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
    const m = await makeMac(cleanups);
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
