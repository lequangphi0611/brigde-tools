import { homedir, userInfo } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { systemClock } from "../../shared/ports/clock.port.ts";
import { DEFAULT_INSTALL_DIR } from "./domain/install-dir.ts";
import { DeployService } from "./deploy-service.ts";
import { HttpAppProbe } from "./infrastructure/http-app-probe.ts";
import { NodeDirLock } from "./infrastructure/node-dir-lock.ts";
import { NodeInstallFiles } from "./infrastructure/node-install-files.ts";
import { PnpmPackageManager, resolveCmdPath } from "./infrastructure/pnpm-package-manager.ts";
import { PowerShell } from "./infrastructure/powershell.ts";
import { PowerShellTaskScheduler } from "./infrastructure/powershell-task-scheduler.ts";
import { PowerShellUserFolders } from "./infrastructure/powershell-user-folders.ts";
import { SqliteDatabaseBackup } from "../../shared/infrastructure/sqlite/sqlite-database-backup.ts";
import { StdinConfirm } from "./infrastructure/stdin-confirm.ts";
import { WindowsAppProcesses } from "./infrastructure/windows-app-processes.ts";
import { WindowsTarZipArchive } from "./infrastructure/windows-tar-zip-archive.ts";
import { InstallService } from "./install-service.ts";
import { RollbackService } from "./rollback-service.ts";
import { RestartService } from "./restart-service.ts";
import { runService } from "./run-service.ts";
import { systemSleeper } from "./sleeper.port.ts";
import { StartService } from "./start-service.ts";
import { StatusService } from "./status-service.ts";
import { StopService } from "./stop-service.ts";
import { UninstallService } from "./uninstall-service.ts";

// Điểm vào CLI vận hành (020a, ADR-0026): `pnpm -s service <lệnh>` và `<installRoot>\bridge-tools.cmd <lệnh>`.
const env = process.env;
const powershell = new PowerShell();
const scheduler = new PowerShellTaskScheduler(powershell);
const processes = new WindowsAppProcesses(powershell);
const probe = new HttpAppProbe();
const files = new NodeInstallFiles();
// Không có npm_execpath (chạy từ bridge-tools.cmd hoặc lối tắt Desktop) → PnpmPackageManager dùng `cmd /c pnpm` (020b, ADR-0027).
const packages = new PnpmPackageManager({ nodePath: process.execPath, pnpmPath: env["npm_execpath"] ?? "", cmdPath: resolveCmdPath(env) });
const common = { scheduler, probe, files, clock: systemClock, sleeper: systemSleeper };
const stopDeps = { ...common, processes };

const folders = new PowerShellUserFolders(powershell, homedir());
const stop = new StopService(stopDeps);
const start = new StartService(common);
const bridgeRoot = env["BRIDGE_TOOLS_ROOT"];
const installRoot = bridgeRoot && bridgeRoot !== "" ? bridgeRoot : DEFAULT_INSTALL_DIR;

const out = (line: string): void => console.log(line);
const deployEnvironment = { platform: process.platform, env, homedir: homedir(), tzOffsetMinutes: -new Date().getTimezoneOffset() };
const dirLock = new NodeDirLock(systemClock);
const confirm = new StdinConfirm();
const database = new SqliteDatabaseBackup();

const result = await runService(process.argv.slice(2), {
  install: (request) =>
    new InstallService({ ...common, packages, folders }).execute(request, {
      platform: process.platform,
      env,
      homedir: homedir(),
      // apps/app/src/cli/service/main.ts -> gốc repo
      sourceDir: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", ".."),
      nodePath: process.execPath,
      user: `${env["USERDOMAIN"] ?? ""}\\${env["USERNAME"] ?? userInfo().username}`.replace(/^\\/, ""),
    }),
  operate: {
    start: (root) => start.execute(root),
    stop: (root) => stop.execute(root),
    restart: (root) => new RestartService(stop, start).execute(root),
    status: (root) => new StatusService(common).execute(root),
    uninstall: (root) => new UninstallService({ ...stopDeps, folders }).execute(root),
  },
  deploy: (request) =>
    new DeployService({
      ...stopDeps,
      packages,
      zip: new WindowsTarZipArchive(),
      folders,
      confirm,
      database,
      dirLock,
      out,
    }).execute(request, deployEnvironment, installRoot),
  rollback: (request) => new RollbackService({ ...stopDeps, confirm, database, dirLock, out }).execute(request, deployEnvironment, installRoot),
  // Chỉ lệnh `user` nạp module khôi phục (node:sqlite, context Identity); lệnh vận hành khác không đụng tới. L6 giữ nguyên.
  user: async (args) => (await import("../user/main-user.ts")).mainUser(args, installRoot),
  installRoot,
  fromInstallDir: Boolean(bridgeRoot),
});
for (const line of result.lines) console.log(line);
process.exitCode = result.exitCode;
