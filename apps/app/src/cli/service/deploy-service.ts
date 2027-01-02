import { parseBuildInfo } from "../../shared/infrastructure/build-info.ts";
import { resolveDataDir } from "../../shared/infrastructure/data-dir.ts";
import type { Clock } from "../../shared/ports/clock.port.ts";
import type { AppProbe } from "./app-probe.port.ts";
import type { AppProcesses } from "./app-processes.port.ts";
import type { Confirm } from "./confirm.port.ts";
import type { DatabaseBackup } from "../../shared/ports/database-backup.port.ts";
import { formatDeployDetail, formatDeployLine, type DeployLevel } from "./domain/format-deploy-line.ts";
import { formatLocalTime } from "./domain/format-local-time.ts";
import { inspectZipEntries } from "./domain/inspect-zip-entries.ts";
import { pickLatestZip } from "./domain/pick-latest-zip.ts";
import { parseCurrentRelease, releaseId } from "./domain/release-id.ts";
import { parseServiceConfig, type ServiceConfig } from "./domain/service-config.ts";
import { servicePlatform, type ServicePlatform } from "./domain/service-platform.ts";
import { parseCurrentBuildSource, zipFreshness } from "./domain/zip-freshness.ts";
import { DatabaseBackupError } from "../../shared/ports/database-backup.port.ts";
import { backupFileName, serializeDeployRecord, type DeployBackup } from "./domain/deploy-record.ts";
import { backupsToPrune, releasesToPrune } from "./domain/retention.ts";
import type { DirLock } from "./dir-lock.port.ts";
import { acquireWithRetry, activateRelease, rerunApp, startAndVerify, stopAndWait, type StartOutcome } from "./release-switch.ts";
import type { InstallFiles } from "./install-files.port.ts";
import type { PackageEnv, PackageManager } from "./package-manager.port.ts";
import type { Sleeper } from "./sleeper.port.ts";
import type { TaskScheduler } from "./task-scheduler.port.ts";
import type { UserFolders } from "./user-folders.port.ts";
import type { ZipArchive } from "./zip-archive.port.ts";

export interface DeployRequest {
  /** Đường dẫn zip chỉ định; thiếu = tìm trong Downloads. */
  readonly zip?: string;
  readonly yes: boolean;
}

export interface DeployEnvironment {
  readonly platform: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly homedir: string;
  /** Phút lệch về phía đông UTC của giờ máy (để in giờ cho người). */
  readonly tzOffsetMinutes: number;
}

export interface DeployDeps {
  readonly scheduler: TaskScheduler;
  readonly processes: AppProcesses;
  readonly probe: AppProbe;
  readonly files: InstallFiles;
  readonly clock: Clock;
  readonly sleeper: Sleeper;
  readonly packages: PackageManager;
  readonly zip: ZipArchive;
  readonly folders: UserFolders;
  readonly confirm: Confirm;
  readonly database: DatabaseBackup;
  readonly dirLock: DirLock;
  /** Ghi một dòng ra stdout ngay (thật: `console.log`). */
  readonly out: (line: string) => void;
}

const P = "deploy" as const;

class Finish extends Error {
  constructor(readonly exitCode: 0 | 1 | 2) {
    super("finish");
  }
}

interface SwitchContext {
  readonly platform: ServicePlatform;
  readonly installRoot: string;
  readonly config: ServiceConfig;
  readonly dataDir: string;
  readonly currentId: string;
  readonly id: string;
  readonly releaseDir: string;
}

/** Dựng release thất bại ở một bước (AC-9). */
class BuildFailure extends Error {
  constructor(
    readonly step: string,
    readonly extra?: string,
  ) {
    super(step);
  }
}

/** `deploy [zip] [--yes]` (020b, ADR-0027). Dòng in ra ngay qua `deps.out`; trả mã thoát. */
export class DeployService {
  constructor(private readonly deps: DeployDeps) {}

  async execute(request: DeployRequest, environment: DeployEnvironment, installRoot: string): Promise<0 | 1 | 2> {
    const { out } = this.deps;
    const releaseLock = { current: null as { release(): void } | null };
    try {
      await this.run(request, environment, installRoot, releaseLock);
      return 0;
    } catch (e) {
      if (e instanceof Finish) return e.exitCode;
      out(formatDeployLine(P, "FAIL", "unexpected"));
      return 1;
    } finally {
      releaseLock.current?.release();
    }
  }

  private line(level: DeployLevel, ...parts: (string | undefined)[]): void {
    this.deps.out(formatDeployLine(P, level, ...parts));
  }
  private fail(exitCode: 1 | 2, ...parts: (string | undefined)[]): never {
    this.line("FAIL", ...parts);
    throw new Finish(exitCode);
  }

  private async run(request: DeployRequest, environment: DeployEnvironment, installRoot: string, lock: { current: { release(): void } | null }): Promise<void> {
    const { scheduler, probe, files, clock, zip, confirm, database, dirLock, out } = this.deps;
    const detail = (key: "dir" | "log" | "backup" | "zip", value: string) => out(formatDeployDetail(P, key, value));

    // 1. Kiểm trước (AC-3): không ghi gì, không dừng app.
    const platform = servicePlatform(environment.platform);
    if (!platform) this.fail(2, "unsupported_platform");
    const { paths, path: p } = platform;
    const config = parseServiceConfig(files.readTextOrNull(paths.serviceJson(installRoot)));
    if (!config) this.fail(2, "not_installed");
    const task = await scheduler.query(config.taskName);
    if (task.state === "missing") this.fail(2, "not_installed");
    const current = parseCurrentRelease(files.readTextOrNull(paths.currentTxt(installRoot)));
    if (!current.ok || !files.exists(paths.release(installRoot, current.id))) this.fail(2, "current_invalid");
    const currentId = current.id;

    const acquired = dirLock.acquire(installRoot, "deploy.lock");
    if (acquired === "busy") this.fail(2, "deploy_in_progress");
    lock.current = acquired;

    if (task.state === "disabled") this.fail(2, "task_disabled");
    if (platform.checksNodePath && !files.exists(config.nodePath)) this.fail(2, "node_missing");

    const zipFile = await this.findZip(platform, request, detail);
    const listing = await zip.list(zipFile);
    if (!listing.ok) this.fail(2, "zip_corrupt");
    const inspection = inspectZipEntries(listing.entries);
    if (!inspection.ok) this.fail(2, inspection.error);

    const stat = files.stat(zipFile);
    if (!stat) this.fail(2, "zip_not_found");
    const sha256 = await zip.sha256(zipFile);
    const downloadedAt = new Date(stat.mtimeMs).toISOString();
    const currentBuildText = files.readTextOrNull(paths.buildInfo(installRoot, currentId));
    const freshness = zipFreshness({ sha256, mtimeMs: stat.mtimeMs }, parseCurrentBuildSource(currentBuildText));
    const local = (iso: string) => formatLocalTime(iso, environment.tzOffsetMinutes);
    if (freshness.result === "already_deployed") this.fail(2, "already_deployed", `release=${currentId}`);
    if (freshness.result === "older") {
      this.line("INFO", `zip_downloaded=${local(downloadedAt)}`, `current_downloaded=${local(freshness.currentDownloadedAt)}`);
      this.fail(2, "zip_older_than_current");
    }
    if (freshness.result === "unknown") this.line("WARN", "current_build_unknown");

    let dataDir: string;
    try {
      dataDir = resolveDataDir({ ...environment.env, ...config.env }, environment.platform, environment.homedir);
    } catch {
      return this.fail(2, "config_invalid", "field=APP_DATA_DIR");
    }
    let dbVersion: number | null;
    try {
      dbVersion = database.schemaVersion(paths.dbFile(dataDir));
    } catch {
      return this.fail(2, "db_corrupt");
    }
    if (dbVersion !== null && inspection.maxMigration < dbVersion) this.fail(2, "schema_older_than_db");

    const probed = await probe.responds(config.port, 1_000);
    if (probed === "app" && task.state !== "running") this.fail(2, "running_outside_task", `port=${config.port}`);
    if (probed === "other") this.fail(2, "port_in_use", `port=${config.port}`);

    // 2. In thông tin và hỏi (AC-6).
    const size = (stat.size / (1024 * 1024)).toFixed(1);
    this.line("INFO", `zip="${p.basename(zipFile)}"`, `downloaded=${local(downloadedAt)}`, `size=${size}`, `commit=${inspection.commit ?? "none"}`);
    const currentInfo = currentBuildText === null ? null : parseBuildInfo(currentBuildText);
    this.line("INFO", `current=${currentId}`, `commit=${currentInfo?.commit ?? "none"}`, `port=${config.port}`);
    if (!request.yes && !(await confirm.ask("Deploy file này? (y/N) "))) {
      this.line("CANCEL");
      throw new Finish(0);
    }

    // 3. Dựng release mới khi bản cũ vẫn chạy (AC-7…AC-9).
    const id = releaseId(clock.now().toISOString());
    const releaseDir = paths.release(installRoot, id);
    try {
      await this.build({ platform, env: platform.packageEnv(environment.env, config.env) ?? undefined, installRoot, currentId, id, releaseDir, zipFile, sha256, downloadedAt, commit: inspection.commit });
    } catch (e) {
      if (!(e instanceof BuildFailure)) throw e;
      let leftover = false;
      if (e.extra !== "reason=release_exists") {
        try {
          files.removeTree(releaseDir);
        } catch {
          leftover = true;
        }
      }
      this.line("FAIL", `step=${e.step}`, e.extra);
      if (leftover) detail("dir", releaseDir);
      if (e.step.startsWith("pnpm_")) detail("log", paths.installLog(installRoot));
      throw new Finish(1);
    }

    // 4. Đổi bản (AC-10, AC-12, AC-13, AC-14) rồi dọn và ghi lối tắt (AC-15, AC-16).
    const switched = await this.switchRelease({ platform, installRoot, config, dataDir, currentId, id, releaseDir });
    await this.housekeeping(platform, installRoot, id, currentId, switched.backup, environment);
    this.line("OK", `release=${id}`, `previous=${currentId}`);
    if (switched.backup) detail("backup", paths.backupFile(dataDir, switched.backup.file));
  }

  /** Dừng → sao lưu → ghi deploy.json/current.txt/launcher → chạy → health check. Lỗi: chạy lại bản cũ hoặc tự rollback; ném `Finish(1)`. */
  private async switchRelease(c: SwitchContext): Promise<{ backup: DeployBackup | null }> {
    const { files, clock } = this.deps;
    const { paths } = c.platform;
    const prepared = await this.stopAndBackup(c);
    if (!prepared.ok) return this.failBeforeRecord(c, prepared.step, prepared.reason);
    const backup = prepared.backup;

    this.line("STEP", "switch");
    const record = { release: c.id, previous: c.currentId, deployedAt: clock.now().toISOString(), backup };
    try {
      files.writeText(paths.deployJson(c.installRoot), serializeDeployRecord(record));
    } catch {
      try {
        files.removeFile(paths.deployJson(c.installRoot));
      } catch {
        // deploy.json dở dang không hợp lệ vì release ≠ current.txt
      }
      return this.failBeforeRecord(c, "switch");
    }
    try {
      activateRelease({ files, platform: c.platform }, c.installRoot, c.id);
    } catch {
      return this.autoRevert(c, backup, { step: "switch" });
    }

    const started: StartOutcome = await startAndVerify(this.asSwitchDeps(c.platform), c.config, c.id, (step) => this.line("STEP", step));
    if (!started.ok) return this.autoRevert(c, backup, { step: started.step, detail: started.detail });
    return { backup };
  }

  private asSwitchDeps(platform: ServicePlatform) {
    const { scheduler, processes, probe, files, clock, sleeper, dirLock } = this.deps;
    return { scheduler, processes, probe, files, clock, sleeper, dirLock, platform };
  }

  /** STEP stop + STEP backup; khoá dataDir chỉ giữ trong hàm này và nhả trước khi trả về (kể cả lỗi). Mọi exception → `reason=unexpected` để vào `failBeforeRecord`. */
  private async stopAndBackup(c: SwitchContext): Promise<{ ok: true; backup: DeployBackup | null } | { ok: false; step: "stop" | "backup"; reason: string }> {
    const { files, clock, database } = this.deps;
    const { paths } = c.platform;
    let step: "stop" | "backup" = "stop";
    let dataLock: { release(): void } | null = null;
    try {
      this.line("STEP", "stop");
      if (!(await stopAndWait(this.asSwitchDeps(c.platform), c.installRoot, c.config))) return { ok: false, step: "stop", reason: "stop_timeout" };
      if (files.exists(c.dataDir)) {
        const got = await acquireWithRetry(this.deps, c.dataDir, "instance.lock");
        if (got === "busy") return { ok: false, step: "stop", reason: "data_dir_busy" };
        dataLock = got;
      }
      step = "backup";
      this.line("STEP", "backup");
      const dbFile = paths.dbFile(c.dataDir);
      if (database.schemaVersion(dbFile) === null) return { ok: true, backup: null };
      const takenAt = clock.now().toISOString();
      const file = backupFileName(takenAt);
      try {
        files.ensureDir(paths.backups(c.dataDir));
        const { schemaVersion } = database.snapshot(dbFile, paths.backupFile(c.dataDir, file));
        return { ok: true, backup: { file, takenAt, schemaVersion } };
      } catch (e) {
        return { ok: false, step: "backup", reason: e instanceof DatabaseBackupError ? e.code : "write_failed" };
      }
    } catch {
      return { ok: false, step, reason: "unexpected" };
    } finally {
      try {
        dataLock?.release();
      } catch {
        // nhả khoá lỗi không che lỗi gốc
      }
    }
  }

  /** AC-12: lỗi trước khi có deploy.json: chạy lại bản cũ, DB không đổi. */
  private async failBeforeRecord(c: SwitchContext, step: string, reason?: string): Promise<never> {
    const ok = await rerunApp(this.asSwitchDeps(c.platform), c.config);
    this.line("FAIL", `step=${step}`, reason ? `reason=${reason}` : undefined, `rollback=${ok ? "ok" : "failed"}`);
    if (!ok) this.deps.out(formatDeployDetail(P, "log", c.platform.paths.serviceLog(c.installRoot)));
    throw new Finish(1);
  }

  /** AC-13, AC-14: tự rollback về bản cũ, luôn khôi phục DB từ bản sao vừa tạo (hoặc xoá DB bản mới tạo nếu trước đó không có DB). */
  private async autoRevert(c: SwitchContext, backup: DeployBackup | null, failure: { step: string; detail?: string }): Promise<never> {
    const { files, database, out } = this.deps;
    const { paths } = c.platform;
    const dbFile = paths.dbFile(c.dataDir);
    const stuck = (at: string): never => {
      this.line("FAIL", `step=${failure.step}`, failure.detail, "rollback=failed", `at=${at}`);
      if (backup) out(formatDeployDetail(P, "backup", paths.backupFile(c.dataDir, backup.file)));
      out(formatDeployDetail(P, "log", paths.serviceLog(c.installRoot)));
      throw new Finish(1);
    };

    this.line("STEP", "revert_stop");
    let stopped = false;
    try {
      stopped = await stopAndWait(this.asSwitchDeps(c.platform), c.installRoot, c.config);
    } catch {
      stopped = false;
    }
    if (!stopped) stuck("revert_stop");

    this.line("STEP", "revert_restore");
    let dataLock: { release(): void } | null = null;
    try {
      if (files.exists(c.dataDir)) {
        const got = await acquireWithRetry(this.deps, c.dataDir, "instance.lock");
        if (got === "busy") return stuck("revert_restore");
        dataLock = got;
      }
      if (backup) database.restore(paths.backupFile(c.dataDir, backup.file), dbFile);
      else for (const f of [dbFile, `${dbFile}-wal`, `${dbFile}-shm`]) files.removeFile(f);
    } catch {
      return stuck("revert_restore");
    } finally {
      dataLock?.release();
    }

    this.line("STEP", "revert_switch");
    try {
      activateRelease({ files, platform: c.platform }, c.installRoot, c.currentId);
    } catch {
      return stuck("revert_switch");
    }

    const started = await startAndVerify(this.asSwitchDeps(c.platform), c.config, c.currentId, (step) => this.line("STEP", `revert_${step}`));
    if (!started.ok) return stuck(`revert_${started.step}`);

    let leftover = false;
    try {
      files.removeFile(paths.deployJson(c.installRoot));
      files.removeTree(c.releaseDir);
    } catch {
      leftover = true;
    }
    this.line("FAIL", `step=${failure.step}`, failure.detail, "rollback=ok");
    if (leftover) out(formatDeployDetail(P, "dir", c.releaseDir));
    out(formatDeployDetail(P, "log", paths.serviceLog(c.installRoot)));
    throw new Finish(1);
  }

  /** AC-15, AC-16: dọn bản cũ + bản sao DB, ghi lối tắt Desktop. Lỗi chỉ là WARN. */
  private async housekeeping(platform: ServicePlatform, installRoot: string, id: string, previous: string, backup: DeployBackup | null, environment: DeployEnvironment): Promise<void> {
    const { files, folders } = this.deps;
    const { paths, path: p, shortcut } = platform;
    try {
      for (const old of releasesToPrune(files.listDir(paths.releases(installRoot)), id, previous)) files.removeTree(paths.release(installRoot, old));
      const config = parseServiceConfig(files.readTextOrNull(paths.serviceJson(installRoot)));
      if (config) {
        const dataDir = resolveDataDir({ ...environment.env, ...config.env }, environment.platform, environment.homedir);
        const dir = paths.backups(dataDir);
        for (const name of backupsToPrune(files.listDir(dir), backup?.file ?? null)) files.removeFile(p.join(dir, name));
      }
    } catch {
      this.line("WARN", "prune_failed");
    }
    try {
      const desktop = await folders.desktop();
      if (desktop === null) throw new Error("no_desktop");
      files.writeText(p.join(desktop, shortcut.fileName), shortcut.content(installRoot), shortcut.mode);
    } catch {
      this.line("WARN", "desktop_shortcut_failed");
    }
  }

  private async findZip({ path: p, isFullPath }: ServicePlatform, request: DeployRequest, detail: (key: "dir" | "log" | "backup" | "zip", value: string) => void): Promise<string> {
    const { files, folders } = this.deps;
    if (request.zip !== undefined) {
      // Lệnh bridge-tools chạy CLI với cwd là thư mục release nên đường dẫn tương đối sẽ bị hiểu sai.
      if (!isFullPath(request.zip)) this.fail(2, "zip_path_not_absolute");
      const stat = files.stat(request.zip);
      if (!stat) this.fail(2, "zip_not_found");
      if (!stat.isFile || !request.zip.toLowerCase().endsWith(".zip")) this.fail(2, "zip_invalid");
      detail("zip", request.zip);
      return request.zip;
    }
    const dir = await folders.downloads();
    if (dir === null) this.fail(2, "downloads_not_found");
    const entries = files.listDir(dir).flatMap((name) => {
      const s = files.stat(p.join(dir, name));
      return s ? [{ name, isFile: s.isFile, mtimeMs: s.mtimeMs }] : [];
    });
    const picked = pickLatestZip(entries);
    if (picked === null) {
      this.line("FAIL", "zip_not_found");
      detail("dir", dir);
      throw new Finish(2);
    }
    return p.join(dir, picked);
  }

  private async build(b: { platform: ServicePlatform; env: PackageEnv | undefined; installRoot: string; currentId: string; id: string; releaseDir: string; zipFile: string; sha256: string; downloadedAt: string; commit: string | null }): Promise<void> {
    const { files, zip, packages, clock } = this.deps;
    const { paths, path: p } = b.platform;
    const exit = (r: { exitCode: number | null }) => `exit=${r.exitCode ?? "none"}`;

    this.line("STEP", "extract");
    if (files.exists(b.releaseDir)) throw new BuildFailure("extract", "reason=release_exists");
    try {
      files.ensureDir(b.releaseDir);
    } catch {
      throw new BuildFailure("extract");
    }
    const extracted = await zip.extract(b.zipFile, b.releaseDir);
    if (!extracted.ok) throw new BuildFailure("extract", exit(extracted));

    this.line("STEP", "copy_config");
    try {
      const fromDir = paths.releaseConfigDir(b.installRoot, b.currentId);
      const toDir = paths.releaseConfigDir(b.installRoot, b.id);
      const configs = files.listDir(fromDir).filter((f) => f.endsWith(".local.json"));
      if (configs.length === 0) this.line("WARN", "claude_config_missing");
      for (const name of configs) if (!files.exists(p.join(toDir, name))) files.copyFile(p.join(fromDir, name), p.join(toDir, name));
    } catch {
      throw new BuildFailure("copy_config");
    }

    this.line("STEP", "write_files");
    try {
      files.writeText(
        paths.buildInfo(b.installRoot, b.id),
        JSON.stringify(
          {
            version: b.id,
            commit: b.commit,
            builtAt: clock.now().toISOString(),
            source: { zip: p.basename(b.zipFile), sha256: b.sha256, downloadedAt: b.downloadedAt },
          },
          null,
          2,
        ) + "\n",
      );
    } catch {
      throw new BuildFailure("write_files");
    }

    const installLog = paths.installLog(b.installRoot);
    this.line("STEP", "pnpm_install");
    const installed = await packages.install(b.releaseDir, installLog, b.env);
    if (!installed.ok) throw new BuildFailure("pnpm_install", exit(installed));
    this.line("STEP", "pnpm_build");
    const built = await packages.build(b.releaseDir, installLog, b.env);
    if (!built.ok) throw new BuildFailure("pnpm_build", exit(built));
  }
}
