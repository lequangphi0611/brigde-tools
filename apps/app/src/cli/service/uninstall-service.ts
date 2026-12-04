import { formatServiceDetail, formatServiceLine } from "./domain/format-service-line.ts";
import { DEFAULT_PORT, parseServiceConfig } from "./domain/service-config.ts";
import { TASK_NAME } from "./domain/task-definition.ts";
import { servicePaths } from "./domain/service-paths.ts";
import type { ServiceResult } from "./service-result.ts";
import { stopApp, type StopDeps } from "./stop-service.ts";
import { TaskSchedulerError } from "./task-scheduler.port.ts";

/** `bridge-tools.cmd uninstall` (AC-19): dừng như `stop` rồi gỡ task. Không xoá `installRoot`, không đụng dataDir. */
export class UninstallService {
  constructor(private readonly deps: StopDeps) {}

  async execute(installRoot: string): Promise<ServiceResult> {
    const { scheduler, files } = this.deps;
    const config = parseServiceConfig(files.readTextOrNull(servicePaths.serviceJson(installRoot)));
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
    lines.push(
      formatServiceLine("OK", "uninstall"),
      formatServiceDetail("dir", installRoot),
      formatServiceLine("WARN", "remove_dir_manually"),
    );
    return { lines, exitCode: 0 };
  }
}
