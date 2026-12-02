import type { ConfiguredProject } from "../contexts/tracking/application/configured-project.port.ts";
import type { PollProjectConfig } from "../contexts/tracking/application/poll-cycle.ts";

/** `ConfiguredProject` đổi được lúc chạy cho e2e (022). Mặc định có project; `reset()` khôi phục mặc định. */
export class SwitchableConfiguredProject implements ConfiguredProject {
  private configured = true;

  constructor(private readonly project: PollProjectConfig) {}

  get(): PollProjectConfig | null {
    return this.configured ? this.project : null;
  }

  set(configured: boolean): void {
    this.configured = configured;
  }

  reset(): void {
    this.configured = true;
  }
}
