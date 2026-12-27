import { loadAppConfig } from "../../shared/infrastructure/app-config.ts";
import { parseBuildInfo } from "../../shared/infrastructure/build-info.ts";
import { resolveDataDir } from "../../shared/infrastructure/data-dir.ts";
import type { Clock } from "../../shared/ports/clock.port.ts";
import type { DatabaseBackup, DatabaseConsolidation } from "../../shared/ports/database-backup.port.ts";
import type { MasterKeyRead } from "../../shared/ports/master-key-store.port.ts";
import type { AppProbe } from "./app-probe.port.ts";
import type { AppProcesses } from "./app-processes.port.ts";
import type { Confirm } from "./confirm.port.ts";
import type { DeployEnvironment } from "./deploy-service.ts";
import type { DirLock, DirLockHandle } from "./dir-lock.port.ts";
import { errorCode } from "./domain/error-code.ts";
import { formatDeployDetail, formatDeployLine, type DeployDetailKey, type DeployLevel } from "./domain/format-deploy-line.ts";
import { maxMigrationInDir } from "./domain/max-migration.ts";
import { logPartName, serializeOrigin, type LogKind } from "./domain/move-package.ts";
import { formatSize, packListing, type LogSummary, type PackInventory } from "./domain/pack-listing.ts";
import { moveCommand, PACK_REQUIRED_FILES, shouldPackSource } from "./domain/pack-source.ts";
import { parseCurrentRelease, releaseId } from "./domain/release-id.ts";
import { claudeSettingsFile, presentNetworkEnv } from "./domain/restore-config.ts";
import { parseServiceConfig, type ServiceConfig } from "./domain/service-config.ts";
import { WINDOWS_PLATFORM, type ServicePlatform } from "./domain/service-platform.ts";
import { psQuote } from "./domain/task-definition.ts";
import type { InstallFiles } from "./install-files.port.ts";
import type { InterruptGuard } from "./interrupt-guard.port.ts";
import type { MovePackageBuilder, PackPart, PublishedPackage } from "./move-package-builder.port.ts";
import type { PassphrasePrompt } from "./passphrase-prompt.port.ts";
import { acquireWithRetry, rerunApp, stopAndWait } from "./release-switch.ts";
import { checkRestoredConfig } from "./restored-config.ts";
import type { Sleeper } from "./sleeper.port.ts";
import type { TaskScheduler } from "./task-scheduler.port.ts";
import type { UserFolders } from "./user-folders.port.ts";

export interface PackDeps {
  readonly scheduler: TaskScheduler;
  readonly processes: AppProcesses;
  readonly probe: AppProbe;
  readonly files: InstallFiles;
  readonly clock: Clock;
  readonly sleeper: Sleeper;
  readonly folders: UserFolders;
  readonly confirm: Confirm;
  readonly database: Pick<DatabaseBackup, "schemaVersion"> & DatabaseConsolidation;
  readonly dirLock: DirLock;
  readonly builder: MovePackageBuilder;
  readonly prompt: PassphrasePrompt;
  readonly interrupts: InterruptGuard;
  readonly readMasterKey: (secretsDir: string) => MasterKeyRead;
  /** Bố cục đường dẫn của bản cài; mặc định Windows. Test khứ hồi trên Linux truyền bản POSIX. */
  readonly platform?: ServicePlatform | undefined;
  /** Ghi một dòng ra stdout ngay (thật: `console.log`). */
  readonly out: (line: string) => void;
}

export const MIN_PASSPHRASE_LENGTH = 12;
const LOCK_FILE = "deploy.lock";
const CLAUDE_CONFIG_FILE = "claude-cli.local.json";

class Finish extends Error {
  constructor(readonly exitCode: 0 | 1 | 2) {
    super("finish");
  }
}

/** Một bước hỏng với mã đã biết. */
class StepFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

interface Plan {
  readonly installRoot: string;
  readonly downloadsDir: string;
  readonly dataDir: string;
  readonly config: ServiceConfig;
  /** File cấu hình Claude CLI đang dùng; có thể không tồn tại. */
  readonly claudeConfig: string;
  readonly release: { readonly id: string; readonly dir: string; readonly commit: string | null };
  readonly sourceFiles: readonly string[];
  readonly networkEnv: readonly string[];
  /** App đang chạy lúc bắt đầu, nên phải được chạy lại khi lỗi. */
  readonly wasRunning: boolean;
}

/** Thứ có trên máy lúc này: dùng cho cả danh sách in ra lẫn các phần niêm phong. */
interface Contents {
  readonly parts: readonly PackPart[];
  readonly inventory: PackInventory;
}

/** Điều người dùng đã đồng ý: mật khẩu, và các phần (trừ log) mà danh sách nói là có trong gói. */
interface Agreed {
  readonly passphrase: string;
  readonly parts: readonly string[];
}

/**
 * `bridge-tools.cmd pack` (183, ADR-0076): đóng gói app, dữ liệu, bí mật và log để chuyển sang máy khác, rồi tắt app trên máy này.
 * Dữ liệu trên máy này không bị đổi. Lỗi ở bất kỳ bước nào trước khi có file gói thì app chạy lại như cũ.
 */
export class PackService {
  constructor(private readonly deps: PackDeps) {}

  async execute(environment: DeployEnvironment, installRoot: string): Promise<0 | 1 | 2> {
    const lock = { current: null as DirLockHandle | null };
    try {
      const plan = await this.preflight(environment, installRoot, lock);
      await this.perform(plan, await this.askUser(plan));
      return 0;
    } catch (e) {
      if (e instanceof Finish) return e.exitCode;
      this.line("FAIL", "unexpected", `code=${errorCode(e)}`);
      return 1;
    } finally {
      lock.current?.release();
    }
  }

  private get platform(): ServicePlatform {
    return this.deps.platform ?? WINDOWS_PLATFORM;
  }
  private line(level: DeployLevel, ...parts: (string | undefined)[]): void {
    this.deps.out(formatDeployLine("pack", level, ...parts));
  }
  private detail(key: DeployDetailKey, value: string): void {
    this.deps.out(formatDeployDetail("pack", key, value));
  }
  private note(text: string): void {
    this.deps.out(`[pack] ${text}`);
  }
  private fail(exitCode: 1 | 2, ...parts: (string | undefined)[]): never {
    this.line("FAIL", ...parts);
    throw new Finish(exitCode);
  }

  /** Kiểm hết trước khi hỏi (AC-2b): thứ mà máy mới sẽ từ chối phải lộ ra ở đây, khi máy cũ còn chạy. Không ghi gì ngoài file khoá. */
  private async preflight(environment: DeployEnvironment, installRoot: string, lock: { current: DirLockHandle | null }): Promise<Plan> {
    const { scheduler, probe, files, folders, database, dirLock, builder } = this.deps;
    const { id: os, paths, path: p } = this.platform;
    if (environment.platform !== "win32") this.fail(2, "unsupported_platform");
    const config = parseServiceConfig(files.readTextOrNull(paths.serviceJson(installRoot)));
    if (!config) this.fail(2, "not_installed");
    const task = await scheduler.query(config.taskName);
    if (task.state === "missing") this.fail(2, "not_installed");
    const current = parseCurrentRelease(files.readTextOrNull(paths.currentTxt(installRoot)));
    if (!current.ok || !files.exists(paths.release(installRoot, current.id))) this.fail(2, "current_invalid");
    const releaseDir = paths.release(installRoot, current.id);
    if (!PACK_REQUIRED_FILES.every((file) => files.exists(p.join(releaseDir, ...file.split("/"))))) {
      this.line("FAIL", "release_incomplete");
      this.note("bản đang chạy thiếu file cần cho máy mới; deploy lại bản mới nhất rồi đóng gói");
      throw new Finish(2);
    }

    const acquired = dirLock.acquire(installRoot, LOCK_FILE);
    if (acquired === "busy") this.fail(2, "deploy_in_progress");
    lock.current = acquired;

    const env = { ...environment.env, ...config.env };
    let dataDir: string;
    try {
      dataDir = resolveDataDir(env, os, environment.homedir);
    } catch {
      return this.fail(2, "config_invalid", "field=APP_DATA_DIR");
    }
    this.checkDatabase(paths.dbFile(dataDir), maxMigrationInDir(files.listDir(paths.releaseMigrations(installRoot, current.id))));

    const configText = files.readTextOrNull(p.join(dataDir, "config.json"));
    if (configText === null) return this.fail(2, "config_missing");
    const restored = checkRestoredConfig(configText, config);
    if (!restored.ok) this.fail(2, "config_invalid", `field=${restored.field}`);
    const loaded = loadAppConfig({
      dataDir,
      readFile: () => configText,
      platform: os,
      defaultClaudeCliConfig: p.join(paths.releaseConfigDir(installRoot, current.id), CLAUDE_CONFIG_FILE),
    });
    if (!loaded.ok) return this.fail(2, "config_invalid", `field=${loaded.error.code === "config_invalid" ? loaded.error.field : "(root)"}`);

    const probed = await probe.responds(config.port, 1_000);
    if (probed === "app" && task.state !== "running") this.fail(2, "running_outside_task", `port=${config.port}`);
    if (probed === "other") this.fail(2, "port_in_use", `port=${config.port}`);
    const downloadsDir = await folders.downloads();
    if (downloadsDir === null) return this.fail(2, "downloads_not_found");

    const buildInfo = files.readTextOrNull(paths.buildInfo(installRoot, current.id));
    return {
      installRoot,
      downloadsDir,
      dataDir,
      config,
      claudeConfig: loaded.config.claudeCliConfig,
      release: { id: current.id, dir: releaseDir, commit: buildInfo === null ? null : parseBuildInfo(buildInfo).commit },
      sourceFiles: builder.listSource(releaseDir, shouldPackSource),
      networkEnv: presentNetworkEnv(env),
      wasRunning: task.state === "running",
    };
  }

  private checkDatabase(dbFile: string, newestMigration: number | null): void {
    let version: number | null;
    try {
      version = this.deps.database.schemaVersion(dbFile);
    } catch {
      return this.fail(2, "db_corrupt");
    }
    if (version === null) this.fail(2, "db_missing");
    if (newestMigration === null || version > newestMigration) this.fail(2, "db_newer_than_release");
  }

  /** Hai danh sách, xác nhận, rồi mật khẩu gõ hai lần (AC-2, AC-3). App vẫn chạy. */
  private async askUser(plan: Plan): Promise<Agreed> {
    const { inventory, parts } = this.contents(plan);
    for (const line of packListing(inventory)) this.note(line);
    this.note("Khi bắt đầu, app trên máy này sẽ dừng; đóng gói xong thì app không tự chạy ở đây nữa. Dữ liệu trên máy này còn nguyên.");
    if (!(await this.deps.confirm.ask("Đóng gói để chuyển máy? (y/N) "))) {
      this.line("CANCEL");
      throw new Finish(0);
    }
    this.note("Đặt mật khẩu cho gói. Mất mật khẩu thì không mở được gói. Đừng để mật khẩu chung chỗ với file gói.");
    for (;;) {
      const passphrase = await this.askPassphrase(`Mật khẩu gói, ít nhất ${MIN_PASSPHRASE_LENGTH} ký tự (không hiện khi gõ): `);
      if ([...passphrase.normalize("NFC")].length < MIN_PASSPHRASE_LENGTH) {
        this.line("WARN", "passphrase_too_short");
        continue;
      }
      if ((await this.askPassphrase("Gõ lại mật khẩu gói: ")).normalize("NFC") === passphrase.normalize("NFC")) return { passphrase, parts: parts.flatMap((part) => ("optional" in part && part.optional ? [] : [part.name])) };
      this.line("WARN", "passphrase_mismatch");
    }
  }

  private async askPassphrase(question: string): Promise<string> {
    const answer = await this.deps.prompt.ask(question);
    if (answer.kind === "no_terminal") this.fail(2, "no_terminal");
    if (answer.kind === "cancelled") {
      this.line("CANCEL");
      throw new Finish(2);
    }
    return answer.text;
  }

  private contents(plan: Plan): Contents {
    const { files, readMasterKey } = this.deps;
    const { paths, path: p, isFullPath } = this.platform;
    const { dataDir, installRoot, claudeConfig } = plan;
    const secretsDir = p.join(dataDir, "secrets");
    const masterKey = readMasterKey(secretsDir);
    const dbFile = paths.dbFile(dataDir);
    const parts: PackPart[] = [
      { name: "origin.json", text: serializeOrigin({ masterKeyId: masterKey.ok ? masterKey.key.keyId : null, networkEnv: plan.networkEnv }) },
      { name: "app.db", file: dbFile },
      { name: "config.json", file: p.join(dataDir, "config.json") },
      { name: "service.json", file: paths.serviceJson(installRoot) },
    ];
    if (masterKey.ok) parts.push({ name: "ai-master.key", file: p.join(secretsDir, "ai-master.key") });

    const hasClaudeConfig = files.exists(claudeConfig);
    if (hasClaudeConfig) parts.push({ name: "claude-cli.json", file: claudeConfig });
    const settings = claudeSettingsFile(files.readTextOrNull(claudeConfig) ?? "");
    const hasSettings = settings !== null && isFullPath(settings) && files.stat(settings)?.isFile === true;
    if (hasSettings) parts.push({ name: "claude-settings.json", file: settings });

    const logs = (kind: LogKind, dir: string): LogSummary => {
      const found = files.listDir(dir).flatMap((fileName) => {
        const name = logPartName(kind, fileName);
        const file = p.join(dir, fileName);
        const stat = name === null ? null : files.stat(file);
        return name !== null && stat?.isFile ? [{ name, file, size: stat.size }] : [];
      });
      parts.push(...found.map(({ name, file }) => ({ name, file, optional: true })));
      return { files: found.length, bytes: found.reduce((sum, { size }) => sum + size, 0) };
    };
    const inventory: PackInventory = {
      releaseId: plan.release.id,
      sourceFiles: plan.sourceFiles.length,
      databaseBytes: [dbFile, `${dbFile}-wal`].reduce((sum, file) => sum + (files.stat(file)?.size ?? 0), 0),
      masterKey: masterKey.ok ? "included" : masterKey.reason === "missing" ? "absent" : "invalid",
      claudeConfig: hasClaudeConfig ? "included" : "absent",
      claudeSettings: settings === null ? "none" : hasSettings ? "included" : "missing",
      appLogs: logs("app", p.join(dataDir, "logs")),
      serviceLogs: logs("service", p.dirname(paths.serviceLog(installRoot))),
      networkEnv: plan.networkEnv,
    };
    return { parts, inventory };
  }

  private async perform(plan: Plan, agreed: Agreed): Promise<void> {
    const { clock, builder, database, interrupts, scheduler } = this.deps;
    const { installRoot, downloadsDir, dataDir, config, release } = plan;
    const hold = interrupts.hold();
    let dataLock: DirLockHandle | null = null;
    let step = "source";
    let wasRunning = plan.wasRunning;
    const checkpoint = (): void => {
      if (hold.interrupted()) throw new StepFailure("interrupted");
    };
    const begin = (next: string): void => {
      checkpoint();
      step = next;
      this.line("STEP", step);
    };
    try {
      let published: PublishedPackage;
      try {
        begin("source");
        const createdAt = clock.now().toISOString();
        const name = `bridge-tools-move-${releaseId(createdAt)}`;
        builder.removeLeftovers(installRoot, downloadsDir);
        const packageDir = builder.copySource(installRoot, name, release.dir, plan.sourceFiles);

        begin("stop");
        // App có thể vừa lên trong lúc người dùng gõ mật khẩu.
        wasRunning ||= (await scheduler.query(config.taskName)).state === "running";
        if (!(await stopAndWait(this.switchDeps(), installRoot, config))) throw new StepFailure("stop_timeout");
        const got = await acquireWithRetry(this.deps, dataDir, "instance.lock");
        if (got === "busy") throw new StepFailure("data_dir_busy");
        dataLock = got;

        begin("seal");
        database.consolidate(this.platform.paths.dbFile(dataDir));
        const header = { name, createdAt, appVersion: release.id, commit: release.commit };
        // Gom lại sau khi app đã dừng: khoá chủ hay log có thể vừa được tạo.
        const { parts } = this.contents(plan);
        this.requireAgreed(agreed.parts, parts);
        const skipped = await builder.seal({ packageDir, header, passphrase: agreed.passphrase, parts });
        for (const part of skipped) this.line("WARN", "log_skipped", `name=${part}`);

        begin("archive");
        published = await builder.publish(packageDir, downloadsDir, checkpoint);
      } catch (e) {
        dataLock?.release();
        dataLock = null;
        return await this.recover(plan, wasRunning, step, hold.interrupted() ? "interrupted" : errorCode(e));
      }

      // Từ đây gói đã hoàn chỉnh: không gì ở dưới được làm hỏng kết quả.
      this.line("STEP", "disable");
      const disabled = await this.disableTask(config.taskName);
      this.cleanUp(plan);
      this.report(plan, published, disabled);
    } finally {
      dataLock?.release();
      hold.release();
    }
  }

  /** Thứ đã hứa là có mà giờ không đọc được (vd khoá chủ đang bị chương trình khác giữ): dừng, không giao một gói thiếu mà báo OK. */
  private requireAgreed(agreed: readonly string[], parts: readonly PackPart[]): void {
    const missing = agreed.filter((name) => !parts.some((part) => part.name === name));
    for (const name of missing) this.line("WARN", "part_missing", `name=${name}`);
    if (missing.length > 0) throw new StepFailure("contents_changed");
  }

  private switchDeps() {
    return { ...this.deps, platform: this.platform };
  }

  private cleanUp({ installRoot, downloadsDir }: Plan): void {
    try {
      this.deps.builder.removeLeftovers(installRoot, downloadsDir);
    } catch {
      this.line("WARN", "leftover");
      this.note("còn phần dở đã mã hoá trong thư mục cài; lần đóng gói sau sẽ xoá");
    }
  }

  /** AC-5: xoá phần dở, đưa máy này về như trước khi chạy lệnh. */
  private async recover(plan: Plan, wasRunning: boolean, step: string, reason: string): Promise<never> {
    this.cleanUp(plan);
    let restart = "not_needed";
    if (wasRunning) {
      this.line("STEP", "restart");
      restart = (step === "source" && (await this.isUp(plan))) || (await rerunApp(this.switchDeps(), plan.config)) ? "ok" : "failed";
    }
    this.line("FAIL", `step=${step}`, `reason=${reason}`, `restart=${restart}`);
    if (restart === "failed") this.detail("log", this.platform.paths.serviceLog(plan.installRoot));
    throw new Finish(1);
  }

  /** App chưa bị dừng (hỏng ở bước `source`): không chạy lại lần nữa. */
  private async isUp({ config }: Plan): Promise<boolean> {
    return (await this.deps.probe.responds(config.port, 1_000)) === "app";
  }

  private async disableTask(taskName: string): Promise<boolean> {
    const { scheduler } = this.deps;
    try {
      await scheduler.disable?.(taskName);
      return (await scheduler.query(taskName)).state === "disabled";
    } catch {
      return false;
    }
  }

  private report(plan: Plan, { file, size, sha256 }: PublishedPackage, disabled: boolean): void {
    const { out } = this.deps;
    const { path: p, command } = this.platform;
    const task = psQuote(plan.config.taskName);
    this.line("OK", `release=${plan.release.id}`, `size=${formatSize(size).replace(" ", "")}`);
    this.detail("file", file);
    if (!disabled) {
      this.line("WARN", "task_not_disabled");
      this.note(`gói vẫn dùng được, nhưng app sẽ tự chạy lại khi đăng nhập Windows. Tắt tay trong PowerShell: Disable-ScheduledTask -TaskName ${task}`);
    }
    this.note("1. Chép file trên vào Downloads của máy Mac.");
    this.note("2. Chuyển dòng lệnh dưới đây sang máy Mac bằng ĐƯỜNG KHÁC với file gói (vd tin nhắn cho chính mình). Lệnh không được lưu ở đâu cả:");
    out("");
    out(moveCommand(p.basename(file, ".tar.gz"), sha256));
    out("");
    this.note("3. Dán lệnh vào Terminal trên Mac rồi nhập mật khẩu gói.");
    this.note(`App trên máy này đã dừng, dữ liệu còn nguyên. Muốn quay về: Enable-ScheduledTask -TaskName ${task} trong PowerShell, rồi & ${psQuote(p.join(plan.installRoot, command.fileName))} start. Đừng để hai máy cùng chạy.`);
    this.note("Trên Mac chạy ổn rồi thì xoá file gói ở cả hai máy.");
  }
}
