import { describe, expect, it } from "vitest";
import { DeployService, type DeployEnvironment, type DeployRequest } from "./deploy-service.ts";
import { deployShortcutCommand } from "./domain/deploy-shortcut.ts";
import { MAC_CONFIG, MAC_DATA_DIR, MAC_HOME, MAC_ROOT as ROOT, makeMacFakes, simulateMacApp } from "./testing/setup-darwin.ts";

const ZIP = `${MAC_HOME}/Downloads/brigde-tools-main (1).zip`;
const SHORTCUT = `${MAC_HOME}/Desktop/Deploy Bridge Tools.command`;
const OLD = "20261203-101500";
const NEW = "20261204-030000";
const RELEASE = `${ROOT}/releases/${NEW}`;
const BACKUP = `${MAC_DATA_DIR}/backups/app-${NEW}.db`;
const MIG = "apps/app/src/shared/infrastructure/sqlite/migrations";
const ENTRIES = ["package.json", "pnpm-lock.yaml", "apps/app/src/main.ts", "apps/app/src/cli/service/main.ts", "scripts/service/launcher.mjs", `${MIG}/0001-a.sql`, `${MIG}/0002-b.sql`];
const ENV: DeployEnvironment = { platform: "darwin", env: { PATH: "/usr/bin:/bin", HOME: MAC_HOME }, homedir: MAC_HOME, tzOffsetMinutes: 420 };

function setup(options: { broken?: ReadonlySet<string> } = {}) {
  const f = makeMacFakes(OLD);
  f.clock.set("2026-12-04T03:00:00Z");
  f.files.seed(`${ROOT}/releases/${OLD}/build-info.json`, JSON.stringify({ version: OLD, commit: null, builtAt: "2026-12-03T10:15:00Z" }));
  f.files.seed(`${ROOT}/releases/${OLD}/config/claude-cli.local.json`, "{}");
  f.files.seed(`${ROOT}/releases/${OLD}/scripts/service/launcher.mjs`, "// cũ");
  f.files.seed(`${ROOT}/releases/20261201-000000/x`, "");
  f.files.seed(`${ROOT}/releases/20261202-000000/x`, "");
  f.files.seed(`${ROOT}/releases/.DS_Store`, "");
  f.files.seed(ZIP, "zipdata");
  f.files.setMtime(ZIP, "2026-12-04T04:00:00Z");
  f.zip.listings.set(ZIP, { ok: true, entries: ENTRIES.map((e) => `brigde-tools-0123abc/${e}`) });
  f.zip.extractFiles.set(ZIP, { "package.json": "{}", "scripts/service/launcher.mjs": "// mới" });
  f.database.versions.set(`${MAC_DATA_DIR}/app.db`, 2);
  simulateMacApp(f, options);
  f.log.length = 0;
  const lines: string[] = [];
  const service = new DeployService({ ...f, out: (l) => lines.push(l) });
  const run = (request: Partial<DeployRequest> = {}) => service.execute({ yes: true, ...request }, ENV, ROOT);
  const wrote = () => f.log.filter((l) => /^(mkdir|copy|write|remove|zip\.extract|pnpm\.|task\.|kill:|db\.|confirm)/.test(l));
  return { ...f, lines, run, wrote };
}

describe("DeployService trên macOS (182, AC-1)", () => {
  it("tìm zip trong ~/Downloads, dựng, đổi bản, dọn, ghi lối tắt: các bước và thứ tự như Windows", async () => {
    const s = setup();
    expect(await s.run()).toBe(0);
    expect(s.lines).toEqual([
      '[deploy] INFO zip="brigde-tools-main (1).zip" downloaded=2026-12-04 11:00 size=0.0 commit=0123abc',
      `[deploy] INFO current=${OLD} commit=none port=4317`,
      ...["extract", "copy_config", "write_files", "pnpm_install", "pnpm_build", "stop", "backup", "switch", "start", "health_check"].map((step) => `[deploy] STEP ${step}`),
      `[deploy] OK release=${NEW} previous=${OLD}`,
      `[deploy] backup=${BACKUP}`,
    ]);
    expect(s.wrote()).toEqual([
      `mkdir:${RELEASE}`,
      `zip.extract:${RELEASE}`,
      `copyfile:${RELEASE}/config/claude-cli.local.json`,
      `write:${RELEASE}/build-info.json`,
      "pnpm.install",
      "pnpm.build",
      "task.end:Bridge Tools",
      `mkdir:${MAC_DATA_DIR}/backups`,
      `db.snapshot:${BACKUP}`,
      `write:${ROOT}/deploy.json`,
      `write:${ROOT}/current.txt`,
      `write:${ROOT}/launcher.mjs`,
      "task.run:Bridge Tools",
      `remove:${ROOT}/releases/20261201-000000`,
      `write:${SHORTCUT}`,
    ]);
    expect(s.files.readText(`${ROOT}/launcher.mjs`)).toBe("// mới");
    expect(s.files.readText(SHORTCUT)).toBe(deployShortcutCommand(ROOT));
    expect(s.files.modes.get(SHORTCUT)).toBe(0o755);
    expect(s.packages.logFiles).toEqual([`${ROOT}/logs/install.log`, `${ROOT}/logs/install.log`]);
    expect(s.dirLock.acquired).toEqual([`${ROOT}/deploy.lock`, `${MAC_DATA_DIR}/instance.lock`]);
    expect(s.dirLock.held.size).toBe(0);
  });

  it("pnpm nhận PATH và proxy đã ghi lúc cài, giữ biến của phiên", async () => {
    const s = setup();
    await s.run();
    const env = { HOME: MAC_HOME, ...MAC_CONFIG.env, PATH: "/opt/homebrew/bin:/usr/bin:/usr/bin:/bin" };
    expect(s.packages.envs).toEqual([env, env]);
  });

  it("zip chỉ định: phải bắt đầu bằng /", async () => {
    const s = setup();
    for (const zip of ["a.zip", "./a.zip", "~/Downloads/a.zip", "C:\\a.zip"]) expect(await s.run({ zip })).toBe(2);
    expect(new Set(s.lines)).toEqual(new Set(["[deploy] FAIL zip_path_not_absolute"]));
    s.folders.downloadsDir = null;
    expect(await s.run({ zip: ZIP })).toBe(0);
    expect(s.lines).toContain(`[deploy] zip=${ZIP}`);
  });

  it("bản mới không lên: tự rollback, khôi phục DB, chạy lại bản cũ", async () => {
    const s = setup({ broken: new Set([NEW]) });
    expect(await s.run()).toBe(1);
    expect(s.lines.slice(-2)).toEqual(["[deploy] FAIL step=start reason=start_timeout rollback=ok", `[deploy] log=${ROOT}/logs/service.log`]);
    expect(s.database.restores).toEqual([{ backup: BACKUP, db: `${MAC_DATA_DIR}/app.db` }]);
    expect(s.files.readText(`${ROOT}/current.txt`)).toBe(OLD);
    expect(s.files.readText(`${ROOT}/launcher.mjs`)).toBe("// cũ");
    expect(s.files.exists(RELEASE)).toBe(false);
    expect(s.files.exists(`${ROOT}/deploy.json`)).toBe(false);
    expect(s.probe.version).toBe(OLD);
  });

  it("không ghi được lối tắt: vẫn OK, chỉ WARN", async () => {
    const s = setup();
    s.folders.desktopDir = null;
    expect(await s.run()).toBe(0);
    expect(s.lines).toContain("[deploy] WARN desktop_shortcut_failed");
  });
});

describe("DeployService trên macOS: node_missing (AC-1b)", () => {
  it("node đã ghi không còn: exit 2, chưa hỏi, chưa ghi, app vẫn chạy", async () => {
    const s = setup();
    s.files.files.delete(MAC_CONFIG.nodePath);
    expect(await s.run({ yes: false })).toBe(2);
    expect(s.lines).toEqual(["[deploy] FAIL node_missing"]);
    expect(s.wrote()).toEqual([]);
    expect(s.scheduler.state).toBe("running");
    expect(s.dirLock.held.size).toBe(0);
  });
});
