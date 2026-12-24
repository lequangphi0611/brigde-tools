import type { AppProcesses } from "../app-processes.port.ts";
import { servicePlatform, WINDOWS_PLATFORM, type ServicePlatform } from "../domain/service-platform.ts";
import type { InstallFiles } from "../install-files.port.ts";
import type { Sleeper } from "../sleeper.port.ts";
import type { TaskScheduler } from "../task-scheduler.port.ts";
import type { UserFolders } from "../user-folders.port.ts";
import { LaunchdTaskScheduler } from "./launchd-task-scheduler.ts";
import { PosixAppProcesses } from "./posix-app-processes.ts";
import { PowerShell } from "./powershell.ts";
import { PowerShellTaskScheduler } from "./powershell-task-scheduler.ts";
import { PowerShellUserFolders } from "./powershell-user-folders.ts";
import { WindowsAppProcesses } from "./windows-app-processes.ts";

export interface PlatformAdapters {
  readonly platform: ServicePlatform;
  readonly scheduler: TaskScheduler;
  readonly processes: AppProcesses;
  readonly folders: UserFolders;
}

export interface PlatformAdapterOptions {
  /** `process.platform`. */
  readonly platform: string;
  readonly homedir: string;
  readonly uid: number;
  readonly files: InstallFiles;
  readonly sleeper: Sleeper;
}

/** Lối tắt và Downloads của macOS thuộc 182. */
const noUserFolders: UserFolders = { downloads: async () => null, desktop: async () => null };

/** Bộ adapter theo hệ điều hành (179, ADR-0075): `darwin` dùng launchd và `ps`; mọi hệ khác dùng bộ PowerShell như trước. */
export function platformAdapters({ platform, homedir, uid, files, sleeper }: PlatformAdapterOptions): PlatformAdapters {
  if (platform === "darwin") {
    return { platform: servicePlatform("darwin")!, scheduler: new LaunchdTaskScheduler({ uid, home: homedir, files, sleeper }), processes: new PosixAppProcesses(), folders: noUserFolders };
  }
  const powershell = new PowerShell();
  return { platform: WINDOWS_PLATFORM, scheduler: new PowerShellTaskScheduler(powershell), processes: new WindowsAppProcesses(powershell), folders: new PowerShellUserFolders(powershell, homedir) };
}
