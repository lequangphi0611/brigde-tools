import type { Clock } from "../../shared/ports/clock.port.ts";
import type { AppProbe } from "./app-probe.port.ts";
import { formatServiceDetail, formatServiceLine } from "./domain/format-service-line.ts";
import { parseCurrentRelease } from "./domain/release-id.ts";
import { parseServiceConfig } from "./domain/service-config.ts";
import { servicePaths } from "./domain/service-paths.ts";
import type { InstallFiles } from "./install-files.port.ts";
import type { ServiceResult } from "./service-result.ts";
import type { Sleeper } from "./sleeper.port.ts";
import { TaskSchedulerError, type TaskScheduler } from "./task-scheduler.port.ts";
import { START_TIMEOUT_MS, waitForProbe } from "./wait-for-app.ts";

export interface StartDeps {
  readonly scheduler: TaskScheduler;
  readonly probe: AppProbe;
  readonly files: InstallFiles;
  readonly clock: Clock;
  readonly sleeper: Sleeper;
}

/** `bridge-tools.cmd start` (AC-16). */
export class StartService {
  constructor(private readonly deps: StartDeps) {}

  async execute(installRoot: string): Promise<ServiceResult> {
    const { scheduler, probe, files } = this.deps;
    const fail = (exitCode: 1 | 2, ...parts: string[]): ServiceResult => ({ lines: [formatServiceLine("FAIL", "start", ...parts)], exitCode });
    const config = parseServiceConfig(files.readTextOrNull(servicePaths.serviceJson(installRoot)));
    if (!config) return fail(2, "not_installed");
    const task = await scheduler.query(config.taskName);
    if (task.state === "missing") return fail(2, "not_installed");
    if (task.state === "disabled") return fail(2, "task_disabled");

    const before = await probe.responds(config.port, 1_000);
    if (before === "app") {
      return task.state === "running"
        ? { lines: [formatServiceLine("OK", "start", "already_running")], exitCode: 0 }
        : fail(2, "running_outside_task", `port=${config.port}`);
    }
    if (before === "other") return fail(2, "port_in_use", `port=${config.port}`);

    try {
      await scheduler.run(config.taskName);
    } catch (e) {
      return fail(1, "run_task", `code=${e instanceof TaskSchedulerError ? e.code : "unknown"}`);
    }
    const up = await waitForProbe(this.deps, config.port, (r) => r === "app", START_TIMEOUT_MS);
    if (!up) {
      return { lines: [formatServiceLine("FAIL", "start", "start_timeout"), formatServiceDetail("log", servicePaths.serviceLog(installRoot))], exitCode: 1 };
    }
    const current = parseCurrentRelease(files.readTextOrNull(servicePaths.currentTxt(installRoot)));
    return { lines: [formatServiceLine("OK", "start", `release=${current.ok ? current.id : "none"}`, `port=${config.port}`)], exitCode: 0 };
  }
}
