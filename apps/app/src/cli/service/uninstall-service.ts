import { formatServiceDetail, formatServiceLine } from "./domain/format-service-line.ts";
import { DEFAULT_PORT, parseServiceConfig } from "./domain/service-config.ts";
import { TASK_NAME } from "./domain/task-definition.ts";
import { WINDOWS_PLATFORM } from "./domain/service-platform.ts";
import { isOurDeployShortcut } from "./domain/deploy-shortcut.ts";
import type { UserFolders } from "./user-folders.port.ts";
import type { ServiceResult } from "./service-result.ts";
import { stopApp, type StopDeps } from "./stop-service.ts";
import { TaskSchedulerError } from "./task-scheduler.port.ts";

/** `bridge-tools.cmd uninstall` (AC-19): dừng như `stop` rồi gỡ task. Không xoá `installRoot`, không đụng dataDir. */
export class UninstallService {
  constructor(private readonly deps: StopDeps & { readonly folders: UserFolders }) {}

  async execute(installRoot: string): Promise<ServiceResult> {
    const { scheduler, files } = this.deps;
    const { paths } = this.deps.platform ?? WINDOWS_PLATFORM;
    const config = parseServiceConfig(files.readTextOrNull(paths.serviceJson(installRoot)));
    const taskName = config?.taskName ?? TASK_NAME;
    const task = await scheduler.query(taskName);
    if (task.state === "missing") return { lines: [formatServiceLine("OK", "uninstall", "already_removed")], exitCode: 0 };

    const lines: string[] = [];
    const outcome = await stopApp(this.deps, installRoot, { port: config?.port ?? DEFAULT_PORT, taskName }, task.state === "running");
    if (outcome === "timeout") lines.push(formatServiceLine("WARN", "stop_timeout"));
    try {
      await scheduler.unregister(taskName);
    } catch (e) {
      return { lines: [...lines, formatServiceLine("FAIL", "uninstall", "unregister_failed", `code=${e instanceof TaskSchedulerError ? e.code : "unknown"}`)], exitCode: 1 };
    }
    lines.push(formatServiceLine("OK", "uninstall"), formatServiceDetail("dir", installRoot), formatServiceLine("WARN", "remove_dir_manually"));
    if (!(await this.removeShortcut(installRoot))) lines.push(formatServiceLine("WARN", "desktop_shortcut_left"));
    return { lines, exitCode: 0 };
  }

  /** AC-16: xoá `Deploy Bridge Tools.cmd` trên Desktop nếu đúng của mình (dòng đánh dấu + đúng installRoot). false = muốn xoá mà lỗi. */
  private async removeShortcut(installRoot: string): Promise<boolean> {
    const { files, folders } = this.deps;
    const { path: p, shortcut } = this.deps.platform ?? WINDOWS_PLATFORM;
    if (!shortcut) return true;
    try {
      const desktop = await folders.desktop();
      if (desktop === null) return true;
      const file = p.join(desktop, shortcut.fileName);
      const text = files.readTextOrNull(file);
      if (text === null || !isOurDeployShortcut(text, installRoot)) return true;
      files.removeFile(file);
      return true;
    } catch {
      return false;
    }
  }
}
