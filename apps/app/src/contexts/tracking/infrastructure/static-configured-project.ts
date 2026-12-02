import type { ConfiguredProject } from "../application/configured-project.port.ts";
import type { PollProjectConfig } from "../application/poll-cycle.ts";

/** Project từ `config.json`, đọc một lần lúc khởi động (022). 013 sẽ thay bằng adapter đọc DB. */
export class StaticConfiguredProject implements ConfiguredProject {
  constructor(private readonly project: PollProjectConfig | null) {}

  get(): PollProjectConfig | null {
    return this.project;
  }
}
