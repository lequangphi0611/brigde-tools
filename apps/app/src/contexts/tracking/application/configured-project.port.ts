import type { PollProjectConfig } from "./poll-cycle.ts";

/**
 * Project đã cấu hình (022). Đồng bộ, không I/O. `null` = chưa có project (poller nằm im).
 * Nhánh thật: cố định suốt đời process; fake: đổi được lúc chạy qua harness.
 */
export interface ConfiguredProject {
  get(): PollProjectConfig | null;
}
