import { loadAppConfig, readConfigGhHost } from "../../shared/infrastructure/app-config.ts";
import { resolveDataDir } from "../../shared/infrastructure/data-dir.ts";
import { GH_HOST_UNSET_HINT, ghHostFromEnv } from "../../shared/infrastructure/gh-host.ts";
import type { Clock } from "../../shared/ports/clock.port.ts";
import type { AppProbe } from "./app-probe.port.ts";
import { commitFromSource } from "./domain/commit-from-source.ts";
import { formatServiceDetail, formatServiceLine } from "./domain/format-service-line.ts";
import { validateInstallDir } from "./domain/install-dir.ts";
import { launchAgentDefinition } from "./domain/launch-agent.ts";
import { pickNodePath } from "./domain/node-path.ts";
import { pnpmCommand } from "./domain/pnpm-command.ts";
import { shouldCopyToRelease } from "./domain/release-copy-filter.ts";
import { releaseId } from "./domain/release-id.ts";
import { DEFAULT_PORT, isValidPort, serializeServiceConfig } from "./domain/service-config.ts";
import { darwinServiceEnv } from "./domain/service-env.ts";
import { servicePlatform } from "./domain/service-platform.ts";
import { TASK_NAME, taskDefinition } from "./domain/task-definition.ts";
import type { InstallFiles } from "./install-files.port.ts";
import type { PackageManager } from "./package-manager.port.ts";
import type { ServiceResult } from "./service-result.ts";
import type { Sleeper } from "./sleeper.port.ts";
import type { UserFolders } from "./user-folders.port.ts";
import { TaskSchedulerError, type TaskScheduler } from "./task-scheduler.port.ts";
import { START_TIMEOUT_MS, waitForProbe } from "./wait-for-app.ts";

export interface InstallRequest {
  /** `--dir`; mặc định theo nền tảng (`C:\tools\bridge-tools`, macOS: `<home>/bridge-tools`). */
  readonly dir?: string;
  /** `--port` đã đổi sang số (NaN nếu không phải số); mặc định 4317. */
  readonly port?: number;
  /** `--commit`. */
  readonly commit?: string;
  /** (180) Biến mang từ máy cũ, chỉ dùng trên macOS; biến do lệnh cài tự ghi hoặc chép từ phiên thì thắng. */
  readonly extraEnv?: Readonly<Record<string, string>>;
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
  /** Lối tắt deploy trên Desktop (020b; macOS: 182). */
  readonly folders: UserFolders;
}

/** Dòng thứ hai của `no_gui_session` (179). */
export const NO_GUI_SESSION_HINT = "hãy đăng nhập vào màn hình của máy Mac (không chỉ SSH) rồi chạy lại lệnh cài";

class StepFailure extends Error {
  constructor(
    readonly step: string,
    readonly extra?: string,
  ) {
    super(step);
  }
}

/** `service install` (AC-6…AC-12; macOS: 179). Kiểm trước (không ghi gì), rồi dựng release và đăng ký task. */
export class InstallService {
  constructor(private readonly deps: InstallDeps) {}

  async execute(request: InstallRequest, environment: InstallEnvironment): Promise<ServiceResult> {
    const { scheduler, probe, packages, files, clock, sleeper, folders } = this.deps;
    const { env } = environment;
    const usage = (...parts: string[]): ServiceResult => ({ lines: [formatServiceLine("FAIL", "install", ...parts)], exitCode: 2 });

    // 1. Kiểm trước, theo thứ tự bảng AC-6; dừng ở lỗi đầu tiên, chưa ghi gì.
    const platform = servicePlatform(environment.platform);
    if (!platform) return usage("unsupported_platform");
    const { paths, path: p } = platform;
    if (!pnpmCommand(env["npm_execpath"], platform.id)) return usage("not_via_pnpm");
    // 181: máy chủ lấy từ biến của phiên cài, không có thì từ `config.json` (khi đó service.json không ghi GH_HOST).
    const envHost = ghHostFromEnv(env["GH_HOST"]);
    const hostUnset = (): ServiceResult => ({ lines: [formatServiceLine("FAIL", "install", "gh_host_unset"), `[service] ${GH_HOST_UNSET_HINT}`], exitCode: 2 });

    let dataDir: string;
    try {
      dataDir = resolveDataDir(env, environment.platform, environment.homedir);
    } catch {
      return envHost ? usage("config_invalid", "field=APP_DATA_DIR") : hostUnset();
    }
    const readFile = (file: string) => files.readText(file);
    const loaded = loadAppConfig({ dataDir, readFile, platform: environment.platform });
    const configHasHost = loaded.ok ? loaded.config.ghHost !== undefined : readConfigGhHost(dataDir, readFile).kind !== "absent";
    if (!envHost && !configHasHost) return hostUnset();
    if (!loaded.ok) return loaded.error.code === "config_missing" ? usage("config_missing") : usage("config_invalid", `field=${loaded.error.field}`);

    const dirCheck = validateInstallDir(request.dir ?? platform.defaultInstallDir(environment.homedir), environment.sourceDir, platform.id, environment.homedir);
    if (!dirCheck.ok) return usage("install_dir_invalid", `reason=${dirCheck.reason}`);
    const installRoot = dirCheck.dir;

    const port = request.port ?? DEFAULT_PORT;
    if (!isValidPort(port)) return usage("port_invalid");

    const commit = commitFromSource(p.basename(environment.sourceDir), request.commit);
    if (!commit.ok) return usage("commit_invalid");

    const blocked = (await scheduler.preflight?.()) ?? null;
    if (blocked === "no_gui_session") return { lines: [formatServiceLine("FAIL", "install", blocked), `[service] ${NO_GUI_SESSION_HINT}`], exitCode: 2 };
    if (blocked !== null) return { lines: [formatServiceLine("FAIL", "install", "step=preflight", `code=${blocked}`)], exitCode: 1 };
    if ((await scheduler.query(TASK_NAME)).state !== "missing") return usage("already_installed");
    const probed = await probe.responds(port, 1_000);
    if (probed === "app") return usage("app_running", `port=${port}`);
    if (probed === "other") return usage("port_in_use", `port=${port}`);

    // macOS: launchd không đọc PATH và biến của Terminal, nên chép vào service.json; Windows giữ như cũ.
    const mac = platform.id === "darwin";
    const nodePath = mac ? pickNodePath({ execPath: environment.nodePath, pathEnv: env["PATH"], sourceDir: environment.sourceDir, realpath: environment.realpath ?? ((file) => file) }) : environment.nodePath;
    const serviceEnv: Record<string, string> = mac
      ? { ...request.extraEnv, ...darwinServiceEnv({ env, homedir: environment.homedir, sourceDir: environment.sourceDir, nodePath, execPath: environment.nodePath, dataDir, ghHost: envHost }) }
      : { ...(envHost ? { GH_HOST: envHost } : {}), ...(env["APP_DATA_DIR"] ? { APP_DATA_DIR: env["APP_DATA_DIR"] } : {}) };

    // 2. Dựng release (từ đây có ghi file). Lỗi trước khi ghi current.txt thì dọn release dở dang.
    const lines: string[] = [];
    const nowIso = clock.now().toISOString();
    const id = releaseId(nowIso);
    const releaseDir = paths.release(installRoot, id);

    const hasClaudeConfig = files.listDir(p.join(environment.sourceDir, "config")).some((f) => f.endsWith(".local.json"));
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
      const logLine = step.startsWith("pnpm_") ? [formatServiceDetail("log", paths.installLog(installRoot))] : [];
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
        files.writeText(paths.buildInfo(installRoot, id), JSON.stringify({ version: id, commit: commit.commit, builtAt: nowIso }, null, 2) + "\n");
      } catch {
        throw new StepFailure("write_files");
      }
      const installLog = paths.installLog(installRoot);
      const exit = (r: { exitCode: number | null }) => `exit=${r.exitCode ?? "none"}`;
      const installed = await packages.install(releaseDir, installLog);
      if (!installed.ok) throw new StepFailure("pnpm_install", exit(installed));
      const built = await packages.build(releaseDir, installLog);
      if (!built.ok) throw new StepFailure("pnpm_build", exit(built));

      try {
        files.writeText(paths.launcher(installRoot), files.readText(p.join(environment.sourceDir, "scripts", "service", "launcher.mjs")));
        files.writeText(
          paths.serviceJson(installRoot),
          serializeServiceConfig({
            port,
            nodePath,
            taskName: TASK_NAME,
            env: serviceEnv,
            installedAt: nowIso,
          }),
          platform.serviceJsonMode,
        );
        files.writeText(p.join(installRoot, platform.command.fileName), platform.command.script(nodePath), platform.command.mode);
        files.writeText(paths.currentTxt(installRoot), id);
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
      await scheduler.register(mac ? launchAgentDefinition({ installRoot, nodePath }) : taskDefinition({ installRoot, nodePath, user: environment.user }));
    } catch (e) {
      return fail("register_task", code(e));
    }
    try {
      await scheduler.run(TASK_NAME);
    } catch (e) {
      return fail("run_task", code(e));
    }
    const up = await waitForProbe({ probe, clock, sleeper }, port, (r) => r === "app", START_TIMEOUT_MS);
    if (!up) return { lines: [...lines, formatServiceLine("FAIL", "install", "step=start_timeout"), formatServiceDetail("log", paths.serviceLog(installRoot))], exitCode: 1 };

    // AC-16 (020b): lối tắt Desktop ghi sau khi cài xong; lỗi chỉ là WARN.
    const shortcut: string[] = [];
    try {
      const desktop = await folders.desktop();
      if (desktop === null) throw new Error("no_desktop");
      files.writeText(p.join(desktop, platform.shortcut.fileName), platform.shortcut.content(installRoot), platform.shortcut.mode);
    } catch {
      shortcut.push(formatServiceLine("WARN", "desktop_shortcut_failed"));
    }

    return { lines: [...lines, formatServiceLine("OK", "install", `release=${id}`, `port=${port}`), formatServiceDetail("dir", installRoot), ...shortcut], exitCode: 0 };
  }
}
