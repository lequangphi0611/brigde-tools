import type { Clock } from "../../shared/ports/clock.port.ts";
import type { AppProbe } from "./app-probe.port.ts";
import type { AppProcesses } from "./app-processes.port.ts";
import { formatServiceLine } from "./domain/format-service-line.ts";
import { parseServiceConfig, type ServiceConfig } from "./domain/service-config.ts";
import { WINDOWS_PLATFORM, type ServicePlatform } from "./domain/service-platform.ts";
import type { InstallFiles } from "./install-files.port.ts";
import type { ServiceResult } from "./service-result.ts";
import type { Sleeper } from "./sleeper.port.ts";
import type { TaskScheduler } from "./task-scheduler.port.ts";
import { STOP_TIMEOUT_MS, waitForProbe } from "./wait-for-app.ts";

export interface StopDeps {
  readonly scheduler: TaskScheduler;
  readonly processes: AppProcesses;
  readonly probe: AppProbe;
  readonly files: InstallFiles;
  readonly clock: Clock;
  readonly sleeper: Sleeper;
  /** (179) Nền tảng của bản cài; mặc định Windows. */
  readonly platform?: ServicePlatform | undefined;
}

export type StopOutcome = "stopped" | "already_stopped" | "timeout";

/**
 * Dừng app (ADR-0026 cách dừng iii): `end` task → kill cây pid app còn sót → chờ cổng hết app tối đa 15 giây.
 * Dùng chung cho `stop` và `uninstall`. `taskRunning` = trạng thái task lúc gọi.
 */
export async function stopApp(deps: StopDeps, installRoot: string, config: Pick<ServiceConfig, "port" | "taskName">, taskRunning: boolean): Promise<StopOutcome> {
  const before = await deps.processes.find(installRoot);
  if (!taskRunning && before.length === 0) return "already_stopped";
  const killLeftovers = await deps.processes.capture?.(before);
  if (taskRunning) await deps.scheduler.end(config.taskName);
  const after = await deps.processes.find(installRoot);
  for (const pid of after) {
    try {
      await deps.processes.killTree(pid);
    } catch {
      // pid có thể đã chết; việc chờ cổng bên dưới quyết định kết quả
    }
  }
  try {
    await killLeftovers?.();
  } catch {
    // như trên
  }
  const gone = await waitForProbe(deps, config.port, (r) => r === "none", STOP_TIMEOUT_MS);
  return gone ? "stopped" : "timeout";
}

/** `bridge-tools.cmd stop` (AC-15). */
export class StopService {
  constructor(private readonly deps: StopDeps) {}

  async execute(installRoot: string): Promise<ServiceResult> {
    const { paths } = this.deps.platform ?? WINDOWS_PLATFORM;
    const config = parseServiceConfig(this.deps.files.readTextOrNull(paths.serviceJson(installRoot)));
    if (!config) return { lines: [formatServiceLine("FAIL", "stop", "not_installed")], exitCode: 2 };
    const task = await this.deps.scheduler.query(config.taskName);
    if (task.state === "missing") return { lines: [formatServiceLine("FAIL", "stop", "not_installed")], exitCode: 2 };
    const outcome = await stopApp(this.deps, installRoot, config, task.state === "running");
    if (outcome === "timeout") return { lines: [formatServiceLine("FAIL", "stop", "stop_timeout", `port=${config.port}`)], exitCode: 1 };
    return { lines: [formatServiceLine("OK", "stop", outcome === "already_stopped" ? "already_stopped" : undefined)], exitCode: 0 };
  }
}
