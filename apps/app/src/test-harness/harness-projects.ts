import type { ConfiguredProjects } from "../tools/translator/contexts/tracking/application/configured-projects.port.ts";
import type { PollProjectConfig } from "../tools/translator/contexts/tracking/application/poll-cycle.ts";
import type { SyncResult } from "../tools/translator/contexts/tracking/application/sync-configured-projects.ts";

/** Điều khiển project cho harness (013a): đọc, đồng bộ (đúng `SyncConfiguredProjects`) và khôi phục mặc định. */
export interface HarnessProjects {
  list: () => ReturnType<ConfiguredProjects["list"]>;
  sync: (configured: readonly PollProjectConfig[]) => SyncResult;
  /** Đồng bộ lại `[FAKE_POLL_PROJECT]` (sau `/reset` đã xoá bảng). */
  reset: () => void;
}
