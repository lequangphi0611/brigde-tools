import { DEV_BUILD_INFO, type BuildInfo } from "../shared/infrastructure/build-info.ts";

/** BuildInfo của app fake (020a): mặc định `dev`; e2e đặt qua `POST /__test__/build-info`, `reset()` về `dev`. */
export class HarnessBuildInfo {
  private current: BuildInfo = DEV_BUILD_INFO;
  get(): BuildInfo {
    return this.current;
  }
  set(info: BuildInfo | null): void {
    this.current = info ?? DEV_BUILD_INFO;
  }
  reset(): void {
    this.current = DEV_BUILD_INFO;
  }
}
