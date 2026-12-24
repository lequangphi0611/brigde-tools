import { parseBuildInfo } from "../../shared/infrastructure/build-info.ts";
import type { AppProbe } from "./app-probe.port.ts";
import { describeLastResult } from "./domain/describe-last-result.ts";
import { formatServiceLine } from "./domain/format-service-line.ts";
import { parseCurrentRelease } from "./domain/release-id.ts";
import { parseServiceConfig } from "./domain/service-config.ts";
import { TASK_NAME } from "./domain/task-definition.ts";
import { WINDOWS_PLATFORM, type ServicePlatform } from "./domain/service-platform.ts";
import type { InstallFiles } from "./install-files.port.ts";
import type { ServiceResult } from "./service-result.ts";
import type { TaskScheduler } from "./task-scheduler.port.ts";

export interface StatusDeps {
  readonly scheduler: TaskScheduler;
  readonly probe: AppProbe;
  readonly files: InstallFiles;
  /** (179) Nền tảng của bản cài; mặc định Windows. */
  readonly platform?: ServicePlatform | undefined;
}

/** `bridge-tools.cmd status` (AC-18): một dòng STATUS; exit 0 khi đọc được trạng thái (kể cả task missing). */
export class StatusService {
  constructor(private readonly deps: StatusDeps) {}

  async execute(installRoot: string): Promise<ServiceResult> {
    const { scheduler, probe, files } = this.deps;
    const { id: platformId, paths } = this.deps.platform ?? WINDOWS_PLATFORM;
    const config = parseServiceConfig(files.readTextOrNull(paths.serviceJson(installRoot)));
    const task = await scheduler.query(config?.taskName ?? TASK_NAME);
    const probed = config ? await probe.responds(config.port, 1_000) : "none";
    const app = probed === "app" ? "up" : probed === "other" ? "other" : "down";

    const current = parseCurrentRelease(files.readTextOrNull(paths.currentTxt(installRoot)));
    let version = "unknown";
    if (current.ok) {
      const text = files.readTextOrNull(paths.buildInfo(installRoot, current.id));
      if (text !== null) version = parseBuildInfo(text).version;
    }
    const parts = [
      `task=${task.state}`,
      `app=${app}`,
      `release=${current.ok ? current.id : "none"}`,
      `version=${version}`,
      `port=${config?.port ?? "unknown"}`,
      `last_run=${task.lastRunAt ?? (task.lastRunUnknown ? "unknown" : "never")}`,
      ...(task.state === "ready" && app === "up" ? ["note=running_outside_task"] : []),
      `last_result=${task.lastResult === null ? "none" : describeLastResult(task.lastResult, platformId)}`,
    ];
    return { lines: [formatServiceLine("STATUS", ...parts)], exitCode: 0 };
  }
}
