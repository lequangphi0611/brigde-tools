import { loadAppConfig, type AppConfig } from "../../shared/infrastructure/app-config.ts";
import { resolveDataDir } from "../../shared/infrastructure/data-dir.ts";
import type { DirLock } from "./dir-lock.port.ts";
import { formatDeployDetail, formatDeployLine, type DeployDetailKey, type DeployLevel } from "./domain/format-deploy-line.ts";
import { maxMigrationInDir } from "./domain/max-migration.ts";
import { parseOrigin, partTarget } from "./domain/move-package.ts";
import { parseCurrentRelease } from "./domain/release-id.ts";
import { carriedServiceEnv, claudeSettingsPath, missingNetworkEnv, preferSessionEnv, restoredAppConfig, restoredClaudeConfig } from "./domain/restore-config.ts";
import { parseRestoreState, RESTORE_STATE_FILE, serializeRestoreState, type PendingRestore } from "./domain/restore-state.ts";
import { isValidPort, parseServiceConfig } from "./domain/service-config.ts";
import { servicePlatform, type ServicePlatform } from "./domain/service-platform.ts";
import { durablePathDirs } from "./domain/session-path.ts";
import { shQuote } from "./domain/sh-quote.ts";
import { TASK_NAME } from "./domain/task-definition.ts";
import type { InstallFiles } from "./install-files.port.ts";
import type { InstallEnvironment, InstallRequest } from "./install-service.ts";
import { MovePackageCorruptError, type LockedPackage, type MovePackageReader, type UnlockedPackage } from "./move-package.port.ts";
import type { PassphrasePrompt } from "./passphrase-prompt.port.ts";
import type { RestoreHost } from "./restore-host.port.ts";
import type { RestoreTarget } from "./restore-target.port.ts";
import type { ServiceResult } from "./service-result.ts";
import type { TaskScheduler } from "./task-scheduler.port.ts";

export interface RestoreDeps {
  readonly reader: MovePackageReader;
  readonly target: RestoreTarget;
  readonly host: RestoreHost;
  readonly prompt: PassphrasePrompt;
  readonly scheduler: TaskScheduler;
  readonly files: InstallFiles;
  readonly dirLock: DirLock;
  readonly install: (request: InstallRequest, environment: InstallEnvironment) => Promise<ServiceResult>;
  readonly start: (installRoot: string) => Promise<ServiceResult>;
  readonly out: (line: string) => void;
}

const MAX_ATTEMPTS = 3;
const PRIVATE_FILE = 0o600;
const LOCK_FILE = "restore.lock";
const CLAUDE_CONFIG = ["config", "claude-cli.local.json"] as const;

class Finish extends Error {
  constructor(readonly exitCode: 0 | 1 | 2) {
    super("finish");
  }
}

/** Mã lỗi hệ thống an toàn để in (không thông điệp, không đường dẫn). */
function errorCode(e: unknown): string {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[A-Z0-9_]+$/.test(code) ? code : "unknown";
}

interface Paths {
  readonly packageDir: string;
  readonly sourceDir: string;
  readonly dataDir: string;
  readonly installRoot: string;
}

/**
 * `service restore` (180, ADR-0074), chạy từ mã nguồn trong gói chuyển máy. Hai chặng: nhận dữ liệu (trọn vẹn hoặc không gì cả),
 * rồi cài và chạy app. Ngắt ở đâu thì chạy lại cũng làm tiếp được; dữ liệu đã nhận không bao giờ bị ghi đè.
 */
export class RestoreService {
  constructor(private readonly deps: RestoreDeps) {}

  async execute(environment: InstallEnvironment): Promise<0 | 1 | 2> {
    try {
      const platform = servicePlatform(environment.platform);
      if (platform?.id !== "darwin") return this.fail(2, "unsupported_platform");
      await this.run(platform, environment);
      return 0;
    } catch (e) {
      if (e instanceof Finish) return e.exitCode;
      if (e instanceof MovePackageCorruptError) {
        this.line("FAIL", "package_corrupt");
        this.note("chép lại file gói từ máy cũ rồi làm lại từ lệnh kiểm SHA-256; vẫn lỗi thì đóng gói lại");
        return 2;
      }
      throw e;
    }
  }

  private line(level: DeployLevel, ...parts: (string | undefined)[]): void {
    this.deps.out(formatDeployLine("restore", level, ...parts));
  }
  private detail(key: DeployDetailKey, value: string): void {
    this.deps.out(formatDeployDetail("restore", key, value));
  }
  private note(text: string): void {
    this.deps.out(`[restore] ${text}`);
  }
  private fail(exitCode: 1 | 2, ...parts: (string | undefined)[]): never {
    this.line("FAIL", ...parts);
    throw new Finish(exitCode);
  }

  private async run(platform: ServicePlatform, environment: InstallEnvironment): Promise<void> {
    const { reader, target, files, dirLock } = this.deps;
    const { path: p } = platform;
    const { sourceDir, homedir } = environment;
    const packageDir = p.dirname(sourceDir);
    const locked = reader.open(packageDir);
    if (!locked) this.fail(2, "not_in_package");

    let dataDir: string;
    try {
      // Một dạng duy nhất từ đây trở đi: dấu `/` cuối hay symlink làm sai chỗ đặt thư mục tạm và lúc đổi tên.
      dataDir = target.followLink(p.resolve(resolveDataDir(environment.env, environment.platform, homedir)));
    } catch {
      return this.fail(2, "config_invalid", "field=APP_DATA_DIR");
    }
    const paths: Paths = { packageDir, sourceDir, dataDir, installRoot: platform.defaultInstallDir(homedir) };

    const lock = dirLock.acquire(packageDir, LOCK_FILE);
    if (lock === "busy") this.fail(2, "busy");
    try {
      target.removeLeftovers(dataDir);
      files.removeFile(p.join(sourceDir, ...CLAUDE_CONFIG));
      const state = parseRestoreState(files.readTextOrNull(p.join(dataDir, RESTORE_STATE_FILE)));
      if (state?.packageId === locked.manifest.packageId) {
        if (state.done) {
          this.line("OK", "already_restored");
          this.detail("dir", dataDir);
          this.note(`xem tình trạng: ${shQuote(p.join(paths.installRoot, platform.command.fileName))} status`);
          return;
        }
        this.line("INFO", "data_kept");
        return await this.bringUp(platform, environment, paths, state);
      }
      await this.requireFreshMachine(platform, paths);
      const pending = await this.receiveData(platform, environment, paths, locked);
      await this.bringUp(platform, environment, paths, pending);
    } finally {
      lock.release();
    }
  }

  /** Kiểm trước khi hỏi mật khẩu: chưa có dữ liệu, chưa có bản cài, có phiên đồ hoạ. */
  private async requireFreshMachine(platform: ServicePlatform, { dataDir, installRoot }: Paths): Promise<void> {
    const { target, scheduler } = this.deps;
    const occupied = !target.isFree(dataDir);
    const installed = (await scheduler.query(TASK_NAME)).state !== "missing";
    if (occupied || installed) this.line("FAIL", occupied ? "data_exists" : "already_installed");
    if (installed) this.noteUninstall(platform, installRoot);
    if (occupied) {
      this.detail("dir", dataDir);
      this.note(`thư mục trên đang có dữ liệu không phải từ gói này; đổi tên nó rồi chạy lại: mv ${shQuote(dataDir)} ${shQuote(`${dataDir}.cu`)}`);
    }
    if (occupied || installed) throw new Finish(2);

    const blocked = (await scheduler.preflight?.()) ?? null;
    if (blocked === "no_gui_session") {
      this.line("FAIL", blocked);
      this.note("hãy đăng nhập vào màn hình của máy Mac (không chỉ SSH) rồi chạy lại");
      throw new Finish(2);
    }
    if (blocked !== null) this.fail(1, "step=preflight", `code=${blocked}`);
  }

  private noteUninstall(platform: ServicePlatform, installRoot: string): void {
    const command = platform.path.join(installRoot, platform.command.fileName);
    const how = this.deps.files.exists(command) ? `${shQuote(command)} uninstall` : `chạy "${platform.command.fileName} uninstall" trong thư mục cài đã chọn bằng --dir`;
    this.note(`máy này đã có một bản cài khác; gỡ trước (dữ liệu của nó được giữ): ${how}`);
  }

  private async unlock(locked: LockedPackage): Promise<UnlockedPackage> {
    for (let left = MAX_ATTEMPTS - 1; ; left--) {
      const answer = await this.deps.prompt.ask("Mật khẩu gói (không hiện khi gõ): ");
      if (answer.kind === "no_terminal") this.fail(2, "no_terminal");
      if (answer.kind === "cancelled") {
        this.line("CANCEL");
        throw new Finish(2);
      }
      const unlocked = await locked.unlock(answer.text);
      if (unlocked) return unlocked;
      if (left === 0) {
        this.line("FAIL", "passphrase_invalid");
        this.note("chắc chắn mật khẩu đúng thì có thể file gói đã hỏng: chép lại và kiểm SHA-256");
        throw new Finish(2);
      }
      this.line("WARN", "passphrase_wrong", `left=${left}`);
    }
  }

  /** Chặng 1: mở gói vào thư mục tạm, kiểm hết, viết lại cấu hình, rồi đổi tên thành `dataDir`. Lỗi trước lúc đổi tên thì không còn gì trên đĩa. */
  private async receiveData(platform: ServicePlatform, environment: InstallEnvironment, paths: Paths, locked: LockedPackage): Promise<PendingRestore> {
    const { target } = this.deps;
    const { dataDir } = paths;
    const unlocked = await this.unlock(locked);
    let staging: string | null = null;
    let step: "unseal" | "commit" = "unseal";
    try {
      this.line("STEP", step);
      staging = target.createStaging(dataDir);
      const pending = await this.fillStaging(platform, environment, paths, unlocked, staging);
      step = "commit";
      target.commit(staging, dataDir);
      staging = null;
      return pending;
    } catch (e) {
      if (e instanceof Finish || e instanceof MovePackageCorruptError) throw e;
      return this.fail(1, `step=${step}`, `code=${errorCode(e)}`);
    } finally {
      unlocked.close();
      if (staging !== null) target.removeLeftovers(dataDir);
    }
  }

  private async fillStaging(platform: ServicePlatform, environment: InstallEnvironment, paths: Paths, unlocked: UnlockedPackage, staging: string): Promise<PendingRestore> {
    const { target, files } = this.deps;
    const { path: p } = platform;
    const { manifest } = unlocked;
    for (const { name } of manifest.parts) {
      const relative = partTarget(name, manifest.name);
      if (relative === null) continue;
      const file = p.join(staging, relative);
      target.ensurePrivateDir(p.dirname(file));
      await unlocked.extract(name, file);
    }
    const has = (part: string) => manifest.parts.some(({ name }) => name === part);
    const origin = parseOrigin(await unlocked.readText("origin.json"));
    const oldService = parseServiceConfig(await unlocked.readText("service.json"));
    const oldConfig = await unlocked.readText("config.json");
    const claudeConfig = has("claude-cli.json") ? await unlocked.readText("claude-cli.json") : null;
    if (!origin || !oldService) throw new MovePackageCorruptError();

    this.verifyData(platform, paths.sourceDir, staging, origin.masterKeyId);
    const { env, dropped } = carriedServiceEnv(oldService.env);
    const pending: PendingRestore = {
      packageId: manifest.packageId,
      name: manifest.name,
      port: oldService.port,
      done: false,
      commit: manifest.commit,
      env,
      droppedEnv: dropped,
      networkEnv: origin.networkEnv,
      claudeConfig,
      claudeSettings: has("claude-settings.json"),
    };
    const config = restoredAppConfig(oldConfig, oldService.env["GH_HOST"]);
    if (config === null) this.fail(2, "config_invalid", "field=(root)");
    const loaded = loadAppConfig({ dataDir: staging, readFile: () => config, platform: environment.platform });
    if (!loaded.ok) return this.fail(2, "config_invalid", `field=${loaded.error.code === "config_invalid" ? loaded.error.field : "(root)"}`);
    if (loaded.config.ghHost === undefined) this.fail(2, "config_invalid", "field=ghHost");
    if (!isValidPort(oldService.port)) this.fail(2, "config_invalid", "field=port");
    files.writeText(p.join(staging, "config.json"), config, PRIVATE_FILE);
    files.writeText(p.join(staging, RESTORE_STATE_FILE), serializeRestoreState(pending), PRIVATE_FILE);
    return pending;
  }

  /** AC-6b: gói mở được chưa chắc dữ liệu dùng được với mã nguồn đi cùng. */
  private verifyData(platform: ServicePlatform, sourceDir: string, staging: string, masterKeyId: string | null): void {
    const { target, files } = this.deps;
    const { path: p } = platform;
    const version = target.schemaVersion(p.join(staging, "app.db"));
    const newest = maxMigrationInDir(files.listDir(p.join(sourceDir, "apps", "app", "src", "shared", "infrastructure", "sqlite", "migrations")));
    if (version === null || newest === null || version > newest) throw new MovePackageCorruptError();
    if (target.masterKeyId(p.join(staging, "secrets")) !== masterKeyId) throw new MovePackageCorruptError();
  }

  /** Chặng 2: cài (hoặc chỉ chạy, nếu lần trước đã cài), rồi báo việc còn lại. */
  private async bringUp(platform: ServicePlatform, environment: InstallEnvironment, paths: Paths, state: PendingRestore): Promise<void> {
    const { scheduler, files, target } = this.deps;
    const { path: p, paths: sp } = platform;
    const { sourceDir, dataDir, installRoot } = paths;
    const warnings: string[][] = state.droppedEnv.map((name) => ["env_dropped", `name=${name}`]);

    const claude = this.claudeConfig(environment, paths, state);
    warnings.push(...claude.warnings);
    const configInSource = p.join(sourceDir, ...CLAUDE_CONFIG);
    const writeClaudeConfig = (file: string, text: string): void => {
      try {
        files.writeText(file, text, PRIVATE_FILE);
      } catch (e) {
        this.fail(1, "step=claude_config", `code=${errorCode(e)}`);
      }
    };

    let result: ServiceResult;
    let step: "install" | "start";
    if ((await scheduler.query(TASK_NAME)).state === "missing") {
      step = "install";
      this.line("STEP", step);
      this.note("cài phụ thuộc và build, mất vài phút");
      const stopGuarding = target.guardPlaintext(configInSource);
      try {
        if (claude.text !== null) writeClaudeConfig(configInSource, claude.text);
        result = await this.deps.install(
          { port: state.port, extraEnv: preferSessionEnv(state.env, environment.env), ...(state.commit === null ? {} : { commit: state.commit }) },
          { ...environment, env: { ...environment.env, GH_HOST: undefined, APP_DATA_DIR: dataDir } },
        );
      } finally {
        files.removeFile(configInSource);
        stopGuarding();
      }
    } else {
      const installed = parseServiceConfig(files.readTextOrNull(sp.serviceJson(installRoot)));
      if (installed?.env["APP_DATA_DIR"] !== dataDir) {
        this.line("FAIL", "already_installed");
        this.noteUninstall(platform, installRoot);
        throw new Finish(2);
      }
      step = "start";
      this.line("STEP", step);
      // Lần cài trước chưa có `claude` mà giờ đã có: bù cấu hình vào release.
      const current = parseCurrentRelease(files.readTextOrNull(sp.currentTxt(installRoot)));
      const inRelease = current.ok ? p.join(sp.release(installRoot, current.id), ...CLAUDE_CONFIG) : null;
      if (claude.text !== null && inRelease !== null && !files.exists(inRelease)) writeClaudeConfig(inRelease, claude.text);
      result = await this.deps.start(installRoot);
    }
    for (const line of result.lines) this.deps.out(line);
    if (result.exitCode !== 0) {
      this.line("FAIL", `step=${step}`);
      this.note("dữ liệu đã khôi phục xong; sửa lỗi ở trên rồi chạy lại đúng lệnh vừa rồi, không phải nhập lại mật khẩu");
      throw new Finish(result.exitCode);
    }

    try {
      target.replacePrivateText(p.join(dataDir, RESTORE_STATE_FILE), serializeRestoreState({ packageId: state.packageId, name: state.name, port: state.port, done: true }));
    } catch {
      warnings.push(["state_not_cleared"]);
    }
    await this.report(platform, environment, paths, state, warnings);
  }

  /** Cấu hình Claude CLI cho máy này; `text` null = không ghi file. */
  private claudeConfig(environment: InstallEnvironment, { sourceDir, dataDir }: Paths, state: PendingRestore): { readonly text: string | null; readonly warnings: string[][] } {
    if (state.claudeConfig === null) return { text: null, warnings: [] };
    const dirs = durablePathDirs([...(environment.env["PATH"] ?? "").split(":"), `${environment.homedir}/.local/bin`, "/opt/homebrew/bin", "/usr/local/bin"], sourceDir);
    const claudePath = this.deps.host.findExecutable("claude", dirs);
    if (claudePath === null) return { text: null, warnings: [["claude_missing"]] };
    const restored = restoredClaudeConfig({ text: state.claudeConfig, claudePath, settingsPath: state.claudeSettings ? claudeSettingsPath(dataDir) : null });
    if (!restored) return { text: null, warnings: [["claude_config_check"]] };
    return { text: restored.text, warnings: [...restored.droppedEnv.map((name) => ["env_dropped", `name=${name}`, "in=claude_cli"]), ...(restored.needsCheck ? [["claude_config_check"]] : [])] };
  }

  private async report(platform: ServicePlatform, environment: InstallEnvironment, { dataDir, installRoot, packageDir }: Paths, state: PendingRestore, warnings: readonly string[][]): Promise<void> {
    const { files, host } = this.deps;
    const { path: p, paths: sp } = platform;
    const configFile = p.join(dataDir, "config.json");
    const serviceJson = sp.serviceJson(installRoot);
    const loaded = loadAppConfig({ dataDir, readFile: (file) => files.readText(file), platform: environment.platform });
    const config: AppConfig | null = loaded.ok ? loaded.config : null;

    this.line("OK", `port=${state.port}`);
    this.detail("url", `http://localhost:${state.port}`);
    this.detail("dir", dataDir);
    const oldLogs = p.join(dataDir, "logs-old", state.name);
    if (files.exists(oldLogs)) this.detail("logs_old", oldLogs);

    const all = [...warnings];
    const missing = missingNetworkEnv(state.networkEnv, parseServiceConfig(files.readTextOrNull(serviceJson))?.env ?? {});
    all.push(...missing.map((name) => ["env_needed", `name=${name}`]));
    for (const parts of all) this.line("WARN", ...parts);
    if (all.some(([code]) => code === "env_dropped" || code === "env_needed")) this.note(`biến nào còn cần thì thêm vào "env" trong ${serviceJson}, rồi chạy: ${shQuote(p.join(installRoot, platform.command.fileName))} restart`);
    if (all.some(([code]) => code === "claude_missing" || code === "claude_config_check")) {
      const current = parseCurrentRelease(files.readTextOrNull(sp.currentTxt(installRoot)));
      const dir = current.ok ? sp.releaseConfigDir(installRoot, current.id) : installRoot;
      this.note(`còn dùng Claude CLI thì cài và đăng nhập claude, rồi tạo hoặc xem lại claude-cli.local.json (mẫu: claude-cli.example.json) trong ${dir}`);
    }
    if (config?.ghHost !== undefined && !(await host.ghLoggedIn(config.ghHost))) {
      this.line("WARN", "gh_not_logged_in");
      this.note(`đăng nhập rồi app tự dùng được, không phải cài lại: gh auth login --hostname ${config.ghHost} --scopes read:project`);
    }
    const hostName = host.hostName().toLowerCase();
    if (config?.network.kind === "lan" && !config.network.hosts.includes(hostName)) {
      this.line("WARN", "lan_hosts_check");
      this.note(`tên máy này là ${hostName}; sửa "lan.hosts" trong ${configFile} rồi restart`);
    }
    this.note("việc còn lại: đăng nhập app và xem dữ liệu; không bật lại app trên máy cũ khi máy này đang chạy");
    this.note(`dùng ổn rồi thì xoá file gói .tar.gz và thư mục ${packageDir}`);
  }
}
