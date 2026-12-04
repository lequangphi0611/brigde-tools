import type { ServiceResult } from "./service-result.ts";
import type { StartService } from "./start-service.ts";
import type { StopService } from "./stop-service.ts";

/** `bridge-tools.cmd restart` (AC-17): stop rồi start; stop FAIL thì dừng ở dòng FAIL của stop. */
export class RestartService {
  constructor(
    private readonly stop: Pick<StopService, "execute">,
    private readonly start: Pick<StartService, "execute">,
  ) {}

  async execute(installRoot: string): Promise<ServiceResult> {
    const stopped = await this.stop.execute(installRoot);
    if (stopped.exitCode !== 0) return stopped;
    const started = await this.start.execute(installRoot);
    return { lines: [...stopped.lines, ...started.lines], exitCode: started.exitCode };
  }
}
