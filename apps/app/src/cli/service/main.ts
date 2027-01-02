import { realpathSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { systemClock } from "../../shared/ports/clock.port.ts";
import { DeployService } from "./deploy-service.ts";
import { HttpAppProbe } from "./infrastructure/http-app-probe.ts";
import { MacRestoreHost } from "./infrastructure/mac-restore-host.ts";
import { NodeMovePackageBuilder, windowsTarPath } from "./infrastructure/move-package/node-move-package-builder.ts";
import { NodeMovePackageReader } from "./infrastructure/move-package/node-move-package-reader.ts";
import { NodeDirLock } from "./infrastructure/node-dir-lock.ts";
import { NodeInstallFiles } from "./infrastructure/node-install-files.ts";
import { NodeRestoreTarget } from "./infrastructure/node-restore-target.ts";
import { platformAdapters } from "./infrastructure/platform-adapters.ts";
import { PnpmPackageManager, resolveCmdPath } from "./infrastructure/pnpm-package-manager.ts";
import { FileMasterKeyStore } from "../../shared/infrastructure/secrets/file-master-key-store.ts";
import { SqliteDatabaseBackup } from "../../shared/infrastructure/sqlite/sqlite-database-backup.ts";
import { SignalInterruptGuard } from "./infrastructure/signal-interrupt-guard.ts";
import { StdinConfirm } from "./infrastructure/stdin-confirm.ts";
import { TtyPassphrasePrompt } from "./infrastructure/tty-passphrase-prompt.ts";
import { InstallService, type InstallEnvironment } from "./install-service.ts";
import { PackService } from "./pack-service.ts";
import { RollbackService } from "./rollback-service.ts";
import { RestartService } from "./restart-service.ts";
import { RestoreService } from "./restore-service.ts";
import { runService } from "./run-service.ts";
import { systemSleeper } from "./sleeper.port.ts";
import { StartService } from "./start-service.ts";
import { StatusService } from "./status-service.ts";
import { StopService } from "./stop-service.ts";
import { UninstallService } from "./uninstall-service.ts";

// Điểm vào CLI vận hành (020a, ADR-0026): `pnpm -s service <lệnh>` và `<installRoot>\bridge-tools.cmd <lệnh>` (macOS: `<installRoot>/bridge-tools <lệnh>`, 179).
const env = process.env;
const probe = new HttpAppProbe();
const files = new NodeInstallFiles();
const { platform, scheduler, processes, folders, zip } = platformAdapters({ platform: process.platform, homedir: homedir(), uid: process.getuid?.() ?? 0, files, sleeper: systemSleeper });
// Không có npm_execpath (chạy từ bridge-tools.cmd hoặc lối tắt Desktop) → PnpmPackageManager dùng `cmd /c pnpm` (020b, ADR-0027), macOS: `env pnpm` (182).
const packages = new PnpmPackageManager({ nodePath: process.execPath, pnpmPath: env["npm_execpath"] ?? "", cmdPath: resolveCmdPath(env), platform: process.platform });
const common = { platform, scheduler, probe, files, clock: systemClock, sleeper: systemSleeper };
const stopDeps = { ...common, processes };

const stop = new StopService(stopDeps);
const start = new StartService(common);
const bridgeRoot = env["BRIDGE_TOOLS_ROOT"];
const installRoot = bridgeRoot && bridgeRoot !== "" ? bridgeRoot : platform.defaultInstallDir(homedir());

const out = (line: string): void => console.log(line);
const deployEnvironment = { platform: process.platform, env, homedir: homedir(), tzOffsetMinutes: -new Date().getTimezoneOffset() };
const dirLock = new NodeDirLock(systemClock);
const confirm = new StdinConfirm();
const database = new SqliteDatabaseBackup();

const installer = new InstallService({ ...common, packages, folders });
const installEnvironment = (): InstallEnvironment => ({
  platform: process.platform,
  env,
  homedir: homedir(),
  // apps/app/src/cli/service/main.ts -> gốc repo
  sourceDir: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", ".."),
  nodePath: process.execPath,
  realpath: (file) => realpathSync(file),
  user: `${env["USERDOMAIN"] ?? ""}\\${env["USERNAME"] ?? userInfo().username}`.replace(/^\\/, ""),
});

const result = await runService(process.argv.slice(2), {
  install: (request) => installer.execute(request, installEnvironment()),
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
      zip,
      folders,
      confirm,
      database,
      dirLock,
      out,
    }).execute(request, deployEnvironment, installRoot),
  rollback: (request) => new RollbackService({ ...stopDeps, confirm, database, dirLock, out }).execute(request, deployEnvironment, installRoot),
  restore: () =>
    new RestoreService({
      reader: new NodeMovePackageReader(),
      target: new NodeRestoreTarget(),
      host: new MacRestoreHost(env),
      prompt: new TtyPassphrasePrompt(),
      scheduler,
      files,
      dirLock,
      install: (request, environment) => installer.execute(request, environment),
      start: (root) => start.execute(root),
      out,
    }).execute(installEnvironment()),
  pack: () =>
    new PackService({
      ...stopDeps,
      folders,
      confirm,
      database,
      dirLock,
      builder: new NodeMovePackageBuilder({ tar: windowsTarPath(env) }),
      prompt: new TtyPassphrasePrompt(),
      interrupts: new SignalInterruptGuard(),
      readMasterKey: (secretsDir) => new FileMasterKeyStore(secretsDir, systemClock).read(),
      out,
    }).execute(deployEnvironment, installRoot),
  // Chỉ lệnh `user` nạp module khôi phục (node:sqlite, context Identity); lệnh vận hành khác không đụng tới. L6 giữ nguyên.
  user: async (args) => (await import("../user/main-user.ts")).mainUser(args, installRoot),
  installRoot,
  fromInstallDir: Boolean(bridgeRoot),
});
for (const line of result.lines) console.log(line);
process.exitCode = result.exitCode;
