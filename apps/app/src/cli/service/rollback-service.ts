import { resolveDataDir } from "../../shared/infrastructure/data-dir.ts";
import type { Clock } from "../../shared/ports/clock.port.ts";
import type { AppProbe } from "./app-probe.port.ts";
import type { AppProcesses } from "./app-processes.port.ts";
import type { Confirm } from "./confirm.port.ts";
import { DatabaseBackupError, type DatabaseBackup } from "../../shared/ports/database-backup.port.ts";
import type { DirLock } from "./dir-lock.port.ts";
import type { DeployEnvironment } from "./deploy-service.ts";
import { backupFileName, parseDeployRecord } from "./domain/deploy-record.ts";
import { formatDeployDetail, formatDeployLine, type DeployLevel } from "./domain/format-deploy-line.ts";
import { formatLocalTime } from "./domain/format-local-time.ts";
import { maxMigrationInDir } from "./domain/max-migration.ts";
import { parseCurrentRelease } from "./domain/release-id.ts";
import { rollbackDbPlan } from "./domain/rollback-db-plan.ts";
import { parseServiceConfig, type ServiceConfig } from "./domain/service-config.ts";
import { servicePlatform, type ServicePlatform } from "./domain/service-platform.ts";
import type { InstallFiles } from "./install-files.port.ts";
import { acquireWithRetry, activateRelease, rerunApp, startAndVerify, stopAndWait } from "./release-switch.ts";
import type { Sleeper } from "./sleeper.port.ts";
import type { TaskScheduler } from "./task-scheduler.port.ts";

export interface RollbackRequest {
  readonly yes: boolean;
}

export interface RollbackDeps {
  readonly scheduler: TaskScheduler;
  readonly processes: AppProcesses;
  readonly probe: AppProbe;
  readonly files: InstallFiles;
  readonly clock: Clock;
  readonly sleeper: Sleeper;
  readonly confirm: Confirm;
  readonly database: DatabaseBackup;
  readonly dirLock: DirLock;
  /** Ghi một dòng ra stdout ngay (thật: `console.log`). */
  readonly out: (line: string) => void;
}

const P = "rollback" as const;

class Finish extends Error {
  constructor(readonly exitCode: 0 | 1 | 2) {
    super("finish");
  }
}

interface Plan {
  readonly platform: ServicePlatform;
  readonly installRoot: string;
  readonly config: ServiceConfig;
  readonly dataDir: string;
  readonly from: string;
  readonly to: string;
  /** Bản sao trong deploy.json sẽ khôi phục; null = giữ DB. */
  readonly restoreFrom: string | null;
}

interface Failure {
  readonly step: string;
  readonly detail?: string;
}

/** `rollback [--yes]` (020b, ADR-0027, AC-17…AC-20): về bản trước một bước; khôi phục DB chỉ khi bản trước không mở được DB hiện tại. */
export class RollbackService {
  constructor(private readonly deps: RollbackDeps) {}

  async execute(request: RollbackRequest, environment: DeployEnvironment, installRoot: string): Promise<0 | 1 | 2> {
    const lock = { current: null as { release(): void } | null };
    try {
      await this.run(request, environment, installRoot, lock);
      return 0;
    } catch (e) {
      if (e instanceof Finish) return e.exitCode;
      this.line("FAIL", "unexpected");
      return 1;
    } finally {
      lock.current?.release();
    }
  }

  private line(level: DeployLevel, ...parts: (string | undefined)[]): void {
    this.deps.out(formatDeployLine(P, level, ...parts));
  }
  private fail(exitCode: 1 | 2, ...parts: (string | undefined)[]): never {
    this.line("FAIL", ...parts);
    throw new Finish(exitCode);
  }

  private async run(request: RollbackRequest, environment: DeployEnvironment, installRoot: string, lock: { current: { release(): void } | null }): Promise<void> {
    const { scheduler, probe, files, confirm, database, dirLock } = this.deps;

    // 1. Kiểm trước (AC-17): không ghi gì, không dừng app.
    const platform = servicePlatform(environment.platform);
    if (!platform) this.fail(2, "unsupported_platform");
    const { paths, path: p } = platform;
    const config = parseServiceConfig(files.readTextOrNull(paths.serviceJson(installRoot)));
    if (!config) this.fail(2, "not_installed");
    const task = await scheduler.query(config.taskName);
    if (task.state === "missing") this.fail(2, "not_installed");
    const current = parseCurrentRelease(files.readTextOrNull(paths.currentTxt(installRoot)));
    if (!current.ok || !files.exists(paths.release(installRoot, current.id))) this.fail(2, "current_invalid");

    const acquired = dirLock.acquire(installRoot, "deploy.lock");
    if (acquired === "busy") this.fail(2, "deploy_in_progress");
    lock.current = acquired;

    const record = parseDeployRecord(files.readTextOrNull(paths.deployJson(installRoot)));
    if (!record || record.release !== current.id) this.fail(2, "no_previous");
    const to = record.previous;
    const prevRoot = paths.release(installRoot, to);
    const required = [prevRoot, p.join(prevRoot, "apps", "app", "web", "dist", "index.html"), p.join(prevRoot, "apps", "app", "src", "main.ts")];
    const targetMax = maxMigrationInDir(files.listDir(paths.releaseMigrations(installRoot, to)));
    if (!required.every((file) => files.exists(file)) || targetMax === null) this.fail(2, "previous_missing", `release=${to}`);

    if (task.state === "disabled") this.fail(2, "task_disabled");
    if (platform.checksNodePath && !files.exists(config.nodePath)) this.fail(2, "node_missing");
    let dataDir: string;
    try {
      dataDir = resolveDataDir({ ...environment.env, ...config.env }, environment.platform, environment.homedir);
    } catch {
      return this.fail(2, "config_invalid", "field=APP_DATA_DIR");
    }
    const probed = await probe.responds(config.port, 1_000);
    if (probed === "app" && task.state !== "running") this.fail(2, "running_outside_task", `port=${config.port}`);
    if (probed === "other") this.fail(2, "port_in_use", `port=${config.port}`);

    // 2. Kế hoạch DB (AC-18).
    let dbVersion: number | null;
    try {
      dbVersion = database.schemaVersion(paths.dbFile(dataDir));
    } catch {
      return this.fail(2, "db_corrupt");
    }
    let backup: { schemaVersion: number } | null = null;
    if (record.backup) {
      try {
        const v = database.schemaVersion(paths.backupFile(dataDir, record.backup.file));
        backup = v === null ? null : { schemaVersion: v };
      } catch {
        backup = null;
      }
    }
    const plan = rollbackDbPlan(dbVersion, targetMax!, backup);
    if (plan === "backup_missing") this.fail(2, "backup_missing");

    const local = (iso: string) => formatLocalTime(iso, environment.tzOffsetMinutes);
    if (plan === "restore") {
      this.line("INFO", `from=${current.id}`, `to=${to}`, "db=restore", `backup_at=${local(record.backup!.takenAt)}`);
      this.line("WARN", "data_loss");
      this.line("INFO", "Dữ liệu ghi sau giờ sao lưu (sticky và việc Todo, bản dịch, đã đọc, project thêm từ UI) sẽ mất; issue thay đổi sau giờ đó có thể được dịch lại và báo lại. DB hiện tại được sao lưu trước khi khôi phục; cần lấy lại dữ liệu thì chép file ở dòng \"backup=\" ra chỗ khác.");
    } else {
      this.line("INFO", `from=${current.id}`, `to=${to}`, "db=keep");
    }
    if (!request.yes && !(await confirm.ask(`Rollback về bản ${to}? (y/N) `))) {
      this.line("CANCEL");
      throw new Finish(0);
    }

    // 3. Thực hiện (AC-19, AC-20).
    await this.perform({
      platform,
      installRoot,
      config,
      dataDir,
      from: current.id,
      to,
      restoreFrom: plan === "restore" ? paths.backupFile(dataDir, record.backup!.file) : null,
    });
  }

  private asSwitchDeps(platform: ServicePlatform) {
    const { scheduler, processes, probe, files, clock, sleeper, dirLock } = this.deps;
    return { scheduler, processes, probe, files, clock, sleeper, dirLock, platform };
  }

  private async perform(p: Plan): Promise<void> {
    const { files, clock, database, out } = this.deps;
    const { paths } = p.platform;
    const dbFile = paths.dbFile(p.dataDir);
    const restoring = p.restoreFrom !== null;
    let safety: string | null = null;

    /** Lỗi trước khi đổi gì: chạy lại bản đang chạy (revert=ok|failed). */
    const failEarly = async (failure: Failure): Promise<never> => {
      const ok = await rerunApp(this.asSwitchDeps(p.platform), p.config);
      this.line("FAIL", `step=${failure.step}`, failure.detail, `revert=${ok ? "ok" : "failed"}`);
      if (!ok) out(formatDeployDetail(P, "log", paths.serviceLog(p.installRoot)));
      throw new Finish(1);
    };

    this.line("STEP", "stop");
    let stopped: boolean;
    try {
      stopped = await stopAndWait(this.asSwitchDeps(p.platform), p.installRoot, p.config);
    } catch {
      return failEarly({ step: "stop", detail: "reason=unexpected" });
    }
    if (!stopped) return failEarly({ step: "stop", detail: "reason=stop_timeout" });

    if (restoring) {
      let dataLock: { release(): void } | null = null;
      try {
        let got: Awaited<ReturnType<typeof acquireWithRetry>>;
        try {
          got = await acquireWithRetry(this.deps, p.dataDir, "instance.lock");
        } catch {
          return await failEarly({ step: "stop", detail: "reason=unexpected" });
        }
        if (got === "busy") return await failEarly({ step: "stop", detail: "reason=data_dir_busy" });
        dataLock = got;

        this.line("STEP", "backup");
        const takenAt = clock.now().toISOString();
        const file = paths.backupFile(p.dataDir, backupFileName(takenAt));
        try {
          files.ensureDir(paths.backups(p.dataDir));
          database.snapshot(dbFile, file);
        } catch (e) {
          dataLock.release();
          dataLock = null;
          return await failEarly({ step: "backup", detail: `reason=${e instanceof DatabaseBackupError ? e.code : "write_failed"}` });
        }
        safety = file;

        this.line("STEP", "restore");
        try {
          database.restore(p.restoreFrom!, dbFile);
        } catch (e) {
          dataLock.release();
          dataLock = null;
          return await this.revert(p, safety, { step: "restore", detail: `reason=${e instanceof DatabaseBackupError ? e.code : "write_failed"}` });
        }
      } finally {
        dataLock?.release();
      }
    }

    this.line("STEP", "switch");
    try {
      activateRelease({ files, platform: p.platform }, p.installRoot, p.to);
    } catch {
      return this.revert(p, safety, { step: "switch" });
    }
    const started = await startAndVerify(this.asSwitchDeps(p.platform), p.config, p.to, (step) => this.line("STEP", step));
    if (!started.ok) return this.revert(p, safety, { step: started.step, detail: started.detail });

    try {
      files.removeFile(paths.deployJson(p.installRoot));
    } catch {
      // deploy.json còn lại không hợp lệ: release ≠ current.txt
    }
    this.line("OK", `release=${p.to}`, `from=${p.from}`, `db=${restoring ? "restored" : "kept"}`);
    if (safety) out(formatDeployDetail(P, "backup", safety));
  }

  /** AC-20: quay lại bản đang chạy trước rollback (khôi phục bản sao an toàn nếu đã khôi phục DB), giữ deploy.json. */
  private async revert(p: Plan, safety: string | null, failure: Failure): Promise<never> {
    const { files, database, out } = this.deps;
    const { paths } = p.platform;
    const stuck = (at: string): never => {
      this.line("FAIL", `step=${failure.step}`, failure.detail, "revert=failed", `at=${at}`);
      if (safety) out(formatDeployDetail(P, "backup", safety));
      out(formatDeployDetail(P, "log", paths.serviceLog(p.installRoot)));
      throw new Finish(1);
    };

    this.line("STEP", "revert_stop");
    let revertStopped = false;
    try {
      revertStopped = await stopAndWait(this.asSwitchDeps(p.platform), p.installRoot, p.config);
    } catch {
      revertStopped = false;
    }
    if (!revertStopped) stuck("revert_stop");

    if (safety !== null) {
      this.line("STEP", "revert_restore");
      let dataLock: { release(): void } | null = null;
      try {
        const got = await acquireWithRetry(this.deps, p.dataDir, "instance.lock");
        if (got === "busy") return stuck("revert_restore");
        dataLock = got;
        database.restore(safety, paths.dbFile(p.dataDir));
      } catch {
        return stuck("revert_restore");
      } finally {
        dataLock?.release();
      }
    }

    this.line("STEP", "revert_switch");
    try {
      activateRelease({ files, platform: p.platform }, p.installRoot, p.from);
    } catch {
      return stuck("revert_switch");
    }
    const started = await startAndVerify(this.asSwitchDeps(p.platform), p.config, p.from, (step) => this.line("STEP", `revert_${step}`));
    if (!started.ok) return stuck(`revert_${started.step}`);

    this.line("FAIL", `step=${failure.step}`, failure.detail, "revert=ok");
    throw new Finish(1);
  }
}
