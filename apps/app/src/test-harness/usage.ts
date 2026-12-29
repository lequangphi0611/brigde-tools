import { Hono } from "hono";
import type { RecordUsage } from "../contexts/monitoring/application/record-usage.ts";
import type { UsageRepository } from "../contexts/monitoring/application/usage-repository.port.ts";
import { VN_DATE_MIN, type VnDate } from "../shared/vn-date.ts";

export interface UsageHarness {
  readonly routes: Hono;
  reset(): void;
}

/**
 * Harness đếm lượt dùng (220). Chỉ lắp ở nhánh fake. `GET /__test__/usage` → `{ days: [{ day, userId, tool, opens, actions }],
 * peaks: [{ day, users, at }] }`, mới nhất trước: số chưa có màn hình nào nên e2e đọc ở đây.
 */
export function usageHarness(deps: { record: Pick<RecordUsage, "restart">; repository: Pick<UsageRepository, "daysSince" | "peaksSince"> }): UsageHarness {
  const routes = new Hono();
  const all = VN_DATE_MIN as VnDate;
  routes.get("/", (c) => c.json({ days: deps.repository.daysSince(all), peaks: deps.repository.peaksSince(all) }));
  return { routes, reset: () => deps.record.restart() };
}
