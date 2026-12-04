import path from "node:path";
import { parseBuildInfo } from "../../shared/infrastructure/build-info.ts";
import { resolveDataDir } from "../../shared/infrastructure/data-dir.ts";
import type { Clock } from "../../shared/ports/clock.port.ts";
import type { AppProbe } from "./app-probe.port.ts";
import type { AppProcesses } from "./app-processes.port.ts";
import type { Confirm } from "./confirm.port.ts";
import type { DatabaseBackup } from "./database-backup.port.ts";
import { formatDeployDetail, formatDeployLine, type DeployLevel } from "./domain/format-deploy-line.ts";
import { formatLocalTime } from "./domain/format-local-time.ts";
import { inspectZipEntries } from "./domain/inspect-zip-entries.ts";
import { pickLatestZip } from "./domain/pick-latest-zip.ts";
import { parseCurrentRelease, releaseId } from "./domain/release-id.ts";
import { parseServiceConfig } from "./domain/service-config.ts";
import { servicePaths } from "./domain/service-paths.ts";
import { parseCurrentBuildSource, zipFreshness } from "./domain/zip-freshness.ts";
import type { DirLock } from "./dir-lock.port.ts";
import type { InstallFiles } from "./install-files.port.ts";
import type { PackageManager } from "./package-manager.port.ts";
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

const w = path.win32;
const P = "deploy" as const;

class Finish extends Error {
  constructor(readonly exitCode: 0 | 1 | 2) {
    super("finish");
  }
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
    if (environment.platform !== "win32") this.fail(2, "unsupported_platform");
    const config = parseServiceConfig(files.readTextOrNull(servicePaths.serviceJson(installRoot)));
    if (!config) this.fail(2, "not_installed");
    const task = await scheduler.query(config.taskName);
    if (task.state === "missing") this.fail(2, "not_installed");
    const current = parseCurrentRelease(files.readTextOrNull(servicePaths.currentTxt(installRoot)));
    if (!current.ok || !files.exists(servicePaths.release(installRoot, current.id))) this.fail(2, "current_invalid");
    const currentId = current.id;

    const acquired = dirLock.acquire(installRoot, "deploy.lock");
    if (acquired === "busy") this.fail(2, "deploy_in_progress");
    lock.current = acquired;

    if (task.state === "disabled") this.fail(2, "task_disabled");

    const zipFile = await this.findZip(request, detail);
    const listing = await zip.list(zipFile);
    if (!listing.ok) this.fail(2, "zip_corrupt");
    const inspection = inspectZipEntries(listing.entries);
    if (!inspection.ok) this.fail(2, inspection.error);

    const stat = files.stat(zipFile);
    if (!stat) this.fail(2, "zip_not_found");
    const sha256 = await zip.sha256(zipFile);
    const downloadedAt = new Date(stat.mtimeMs).toISOString();
    const currentBuildText = files.readTextOrNull(servicePaths.buildInfo(installRoot, currentId));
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
    const dbVersion = database.schemaVersion(servicePaths.dbFile(dataDir));
    if (dbVersion !== null && inspection.maxMigration < dbVersion) this.fail(2, "schema_older_than_db");

    const probed = await probe.responds(config.port, 1_000);
    if (probed === "app" && task.state !== "running") this.fail(2, "running_outside_task", `port=${config.port}`);
    if (probed === "other") this.fail(2, "port_in_use", `port=${config.port}`);

    // 2. In thông tin và hỏi (AC-6).
    const size = (stat.size / (1024 * 1024)).toFixed(1);
    this.line("INFO", `zip="${w.basename(zipFile)}"`, `downloaded=${local(downloadedAt)}`, `size=${size}`, `commit=${inspection.commit ?? "none"}`);
    const currentInfo = currentBuildText === null ? null : parseBuildInfo(currentBuildText);
    this.line("INFO", `current=${currentId}`, `commit=${currentInfo?.commit ?? "none"}`, `port=${config.port}`);
    if (!request.yes && !(await confirm.ask("Deploy file này? (y/N) "))) {
      this.line("CANCEL");
      throw new Finish(0);
    }

    // 3. Dựng release mới khi bản cũ vẫn chạy (AC-7…AC-9).
    const id = releaseId(clock.now().toISOString());
    const releaseDir = servicePaths.release(installRoot, id);
    try {
      await this.build({ installRoot, currentId, id, releaseDir, zipFile, sha256, downloadedAt, commit: inspection.commit });
    } catch (e) {
      if (!(e instanceof BuildFailure)) throw e;
      if (e.extra !== "reason=release_exists") {
        try {
          files.removeTree(releaseDir);
        } catch {
          out(formatDeployDetail(P, "dir", releaseDir));
        }
      }
      this.line("FAIL", `step=${e.step}`, e.extra);
      if (e.step.startsWith("pnpm_")) detail("log", servicePaths.installLog(installRoot));
      throw new Finish(1);
    }
    // TODO(020b bước 5): đổi bản, health check, tự rollback, dọn, lối tắt.
  }

  private async findZip(request: DeployRequest, detail: (key: "dir" | "log" | "backup" | "zip", value: string) => void): Promise<string> {
    const { files, folders } = this.deps;
    if (request.zip !== undefined) {
      const stat = files.stat(request.zip);
      if (!stat) this.fail(2, "zip_not_found");
      if (!stat.isFile || !request.zip.toLowerCase().endsWith(".zip")) this.fail(2, "zip_invalid");
      detail("zip", request.zip);
      return request.zip;
    }
    const dir = await folders.downloads();
    if (dir === null) this.fail(2, "downloads_not_found");
    const entries = files.listDir(dir).flatMap((name) => {
      const s = files.stat(w.join(dir, name));
      return s ? [{ name, isFile: s.isFile, mtimeMs: s.mtimeMs }] : [];
    });
    const picked = pickLatestZip(entries);
    if (picked === null) {
      this.line("FAIL", "zip_not_found");
      detail("dir", dir);
      throw new Finish(2);
    }
    return w.join(dir, picked);
  }

  private async build(b: { installRoot: string; currentId: string; id: string; releaseDir: string; zipFile: string; sha256: string; downloadedAt: string; commit: string | null }): Promise<void> {
    const { files, zip, packages, clock } = this.deps;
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
      const fromDir = servicePaths.releaseConfigDir(b.installRoot, b.currentId);
      const toDir = servicePaths.releaseConfigDir(b.installRoot, b.id);
      const configs = files.listDir(fromDir).filter((f) => f.endsWith(".local.json"));
      if (configs.length === 0) this.line("WARN", "claude_config_missing");
      for (const name of configs) if (!files.exists(w.join(toDir, name))) files.copyFile(w.join(fromDir, name), w.join(toDir, name));
    } catch {
      throw new BuildFailure("copy_config");
    }

    this.line("STEP", "write_files");
    try {
      files.writeText(
        servicePaths.buildInfo(b.installRoot, b.id),
        JSON.stringify(
          {
            version: b.id,
            commit: b.commit,
            builtAt: clock.now().toISOString(),
            source: { zip: w.basename(b.zipFile), sha256: b.sha256, downloadedAt: b.downloadedAt },
          },
          null,
          2,
        ) + "\n",
      );
    } catch {
      throw new BuildFailure("write_files");
    }

    const installLog = servicePaths.installLog(b.installRoot);
    this.line("STEP", "pnpm_install");
    const installed = await packages.install(b.releaseDir, installLog);
    if (!installed.ok) throw new BuildFailure("pnpm_install", exit(installed));
    this.line("STEP", "pnpm_build");
    const built = await packages.build(b.releaseDir, installLog);
    if (!built.ok) throw new BuildFailure("pnpm_build", exit(built));
  }
}
