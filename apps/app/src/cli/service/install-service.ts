import path from "node:path";
import { loadAppConfig, readConfigGhHost } from "../../shared/infrastructure/app-config.ts";
import { resolveDataDir } from "../../shared/infrastructure/data-dir.ts";
import { GH_HOST_UNSET_HINT, ghHostFromEnv } from "../../shared/infrastructure/gh-host.ts";
import type { Clock } from "../../shared/ports/clock.port.ts";
import type { AppProbe } from "./app-probe.port.ts";
import { bridgeToolsCmd } from "./domain/bridge-tools-cmd.ts";
import { commitFromSource } from "./domain/commit-from-source.ts";
import { formatServiceDetail, formatServiceLine } from "./domain/format-service-line.ts";
import { DEFAULT_INSTALL_DIR, validateInstallDir } from "./domain/install-dir.ts";
import { pnpmCommand } from "./domain/pnpm-command.ts";
import { shouldCopyToRelease } from "./domain/release-copy-filter.ts";
import { releaseId } from "./domain/release-id.ts";
import { DEFAULT_PORT, isValidPort, serializeServiceConfig } from "./domain/service-config.ts";
import { servicePaths } from "./domain/service-paths.ts";
import { TASK_NAME, taskDefinition } from "./domain/task-definition.ts";
import type { InstallFiles } from "./install-files.port.ts";
import type { PackageManager } from "./package-manager.port.ts";
import type { ServiceResult } from "./service-result.ts";
import type { Sleeper } from "./sleeper.port.ts";
import type { UserFolders } from "./user-folders.port.ts";
import { DEPLOY_SHORTCUT_FILE, deployShortcutCmd } from "./domain/deploy-shortcut.ts";
import { TaskSchedulerError, type TaskScheduler } from "./task-scheduler.port.ts";
import { START_TIMEOUT_MS, waitForProbe } from "./wait-for-app.ts";

export interface InstallRequest {
  /** `--dir`; mặc định `C:\tools\bridge-tools`. */
  readonly dir?: string;
  /** `--port` đã đổi sang số (NaN nếu không phải số); mặc định 4317. */
  readonly port?: number;
  /** `--commit`. */
  readonly commit?: string;
}

/** Ngữ cảnh phiên chạy lệnh cài (lấy từ process ở `main.ts`, tiêm vào để test). */
export interface InstallEnvironment {
  readonly platform: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly homedir: string;
  /** Thư mục nguồn (gốc repo đã giải nén). */
  readonly sourceDir: string;
  /** `process.execPath`. */
  readonly nodePath: string;
  /** `DOMAIN\user` hiện tại. */
  readonly user: string;
  /** (179) để so `node` trong PATH với `nodePath`; ném khi đường dẫn không tồn tại. */
  readonly realpath?: (p: string) => string;
}

export interface InstallDeps {
  readonly scheduler: TaskScheduler;
  readonly probe: AppProbe;
  readonly packages: PackageManager;
  readonly files: InstallFiles;
  readonly clock: Clock;
  readonly sleeper: Sleeper;
  /** Lối tắt `Deploy Bridge Tools.cmd` trên Desktop (020b). */
  readonly folders: UserFolders;
}

const w = path.win32;

class StepFailure extends Error {
  constructor(
    readonly step: string,
    readonly extra?: string,
  ) {
    super(step);
  }
}

/** `service install` (AC-6…AC-12). Kiểm trước (không ghi gì), rồi dựng release và đăng ký task. */
export class InstallService {
  constructor(private readonly deps: InstallDeps) {}

  async execute(request: InstallRequest, environment: InstallEnvironment): Promise<ServiceResult> {
    const { scheduler, probe, packages, files, clock, sleeper, folders } = this.deps;
    const { env } = environment;
    const usage = (...parts: string[]): ServiceResult => ({ lines: [formatServiceLine("FAIL", "install", ...parts)], exitCode: 2 });

    // 1. Kiểm trước, theo thứ tự bảng AC-6; dừng ở lỗi đầu tiên, chưa ghi gì.
    if (environment.platform !== "win32") return usage("unsupported_platform");
    if (!pnpmCommand(env["npm_execpath"])) return usage("not_via_pnpm");
    // 181: máy chủ lấy từ biến của phiên cài, không có thì từ `config.json` (khi đó service.json không ghi GH_HOST).
    const envHost = ghHostFromEnv(env["GH_HOST"]);
    const hostUnset = (): ServiceResult => ({ lines: [formatServiceLine("FAIL", "install", "gh_host_unset"), `[service] ${GH_HOST_UNSET_HINT}`], exitCode: 2 });

    let dataDir: string;
    try {
      dataDir = resolveDataDir(env, environment.platform, environment.homedir);
    } catch {
      return envHost ? usage("config_invalid", "field=APP_DATA_DIR") : hostUnset();
    }
    const readFile = (p: string) => files.readText(p);
    const loaded = loadAppConfig({ dataDir, readFile, platform: environment.platform });
    const configHasHost = loaded.ok ? loaded.config.ghHost !== undefined : readConfigGhHost(dataDir, readFile).kind !== "absent";
    if (!envHost && !configHasHost) return hostUnset();
    if (!loaded.ok) return loaded.error.code === "config_missing" ? usage("config_missing") : usage("config_invalid", `field=${loaded.error.field}`);

    const dirCheck = validateInstallDir(request.dir ?? DEFAULT_INSTALL_DIR, environment.sourceDir, environment.platform);
    if (!dirCheck.ok) return usage("install_dir_invalid", `reason=${dirCheck.reason}`);
    const installRoot = dirCheck.dir;

    const port = request.port ?? DEFAULT_PORT;
    if (!isValidPort(port)) return usage("port_invalid");

    const commit = commitFromSource(w.basename(environment.sourceDir), request.commit);
    if (!commit.ok) return usage("commit_invalid");

    if ((await scheduler.query(TASK_NAME)).state !== "missing") return usage("already_installed");
    const probed = await probe.responds(port, 1_000);
    if (probed === "app") return usage("app_running", `port=${port}`);
    if (probed === "other") return usage("port_in_use", `port=${port}`);

    // 2. Dựng release (từ đây có ghi file). Lỗi trước khi ghi current.txt thì dọn release dở dang.
    const lines: string[] = [];
    const nowIso = clock.now().toISOString();
    const id = releaseId(nowIso);
    const releaseDir = servicePaths.release(installRoot, id);

    const hasClaudeConfig = files.listDir(w.join(environment.sourceDir, "config")).some((f) => f.endsWith(".local.json"));
    if (!hasClaudeConfig) lines.push(formatServiceLine("WARN", "claude_config_missing"));

    const cleanup = (): void => {
      try {
        files.removeTree(releaseDir);
      } catch {
        lines.push(formatServiceDetail("dir", releaseDir));
      }
    };
    const failStep = (step: string, extra?: string): ServiceResult => {
      cleanup();
      const logLine = step.startsWith("pnpm_") ? [formatServiceDetail("log", servicePaths.installLog(installRoot))] : [];
      return { lines: [...lines, formatServiceLine("FAIL", "install", `step=${step}`, extra), ...logLine], exitCode: 1 };
    };

    try {
      try {
        files.ensureDir(releaseDir);
        files.copyTree(environment.sourceDir, releaseDir, shouldCopyToRelease);
      } catch {
        throw new StepFailure("copy");
      }
      try {
        files.writeText(servicePaths.buildInfo(installRoot, id), JSON.stringify({ version: id, commit: commit.commit, builtAt: nowIso }, null, 2) + "\n");
      } catch {
        throw new StepFailure("write_files");
      }
      const installLog = servicePaths.installLog(installRoot);
      const exit = (r: { exitCode: number | null }) => `exit=${r.exitCode ?? "none"}`;
      const installed = await packages.install(releaseDir, installLog);
      if (!installed.ok) throw new StepFailure("pnpm_install", exit(installed));
      const built = await packages.build(releaseDir, installLog);
      if (!built.ok) throw new StepFailure("pnpm_build", exit(built));

      try {
        files.writeText(servicePaths.launcher(installRoot), files.readText(w.join(environment.sourceDir, "scripts", "service", "launcher.mjs")));
        files.writeText(
          servicePaths.serviceJson(installRoot),
          serializeServiceConfig({
            port,
            nodePath: environment.nodePath,
            taskName: TASK_NAME,
            env: { ...(envHost ? { GH_HOST: envHost } : {}), ...(env["APP_DATA_DIR"] ? { APP_DATA_DIR: env["APP_DATA_DIR"] } : {}) },
            installedAt: nowIso,
          }),
        );
        files.writeText(servicePaths.bridgeToolsCmd(installRoot), bridgeToolsCmd(environment.nodePath));
        files.writeText(servicePaths.currentTxt(installRoot), id);
      } catch {
        throw new StepFailure("write_files");
      }
    } catch (e) {
      if (e instanceof StepFailure) return failStep(e.step, e.extra);
      throw e;
    }

    // 3. Từ đây giữ nguyên file (AC-12): cài lại dùng lại được thư mục.
    const fail = (step: string, extra?: string): ServiceResult => ({ lines: [...lines, formatServiceLine("FAIL", "install", `step=${step}`, extra)], exitCode: 1 });
    const code = (e: unknown) => `code=${e instanceof TaskSchedulerError ? e.code : "unknown"}`;
    try {
      await scheduler.register(taskDefinition({ installRoot, nodePath: environment.nodePath, user: environment.user }));
    } catch (e) {
      return fail("register_task", code(e));
    }
    try {
      await scheduler.run(TASK_NAME);
    } catch (e) {
      return fail("run_task", code(e));
    }
    const up = await waitForProbe({ probe, clock, sleeper }, port, (r) => r === "app", START_TIMEOUT_MS);
    if (!up) return { lines: [...lines, formatServiceLine("FAIL", "install", "step=start_timeout"), formatServiceDetail("log", servicePaths.serviceLog(installRoot))], exitCode: 1 };

    // AC-16 (020b): lối tắt Desktop ghi sau khi cài xong; lỗi chỉ là WARN.
    const shortcut: string[] = [];
    try {
      const desktop = await folders.desktop();
      if (desktop === null) throw new Error("no_desktop");
      files.writeText(w.join(desktop, DEPLOY_SHORTCUT_FILE), deployShortcutCmd(installRoot));
    } catch {
      shortcut.push(formatServiceLine("WARN", "desktop_shortcut_failed"));
    }

    return { lines: [...lines, formatServiceLine("OK", "install", `release=${id}`, `port=${port}`), formatServiceDetail("dir", installRoot), ...shortcut], exitCode: 0 };
  }
}
