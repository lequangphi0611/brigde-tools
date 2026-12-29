import { Hono } from "hono";
import type { RecordSpeed } from "../contexts/monitoring/application/record-speed.ts";
import type { SpeedRepository } from "../contexts/monitoring/application/speed-repository.port.ts";
import { VN_DATE_MIN, type VnDate } from "../shared/vn-date.ts";

export interface SpeedHarness {
  readonly routes: Hono;
  reset(): void;
}

/**
 * Harness số đo tốc độ (222). Chỉ lắp ở nhánh fake. `GET /__test__/speed` ghi ngay các số đang gộp rồi trả `{ hours, days, machine }`, mới nhất trước.
 * App fake không đọc máy nên `machine` luôn rỗng.
 */
export function speedHarness(deps: { record: Pick<RecordSpeed, "flush" | "restart">; repository: Pick<SpeedRepository, "hoursSince" | "daysSince" | "machineSince"> }): SpeedHarness {
  const routes = new Hono();
  const all = VN_DATE_MIN as VnDate;
  routes.get("/", (c) => {
    deps.record.flush();
    return c.json({ hours: deps.repository.hoursSince(all), days: deps.repository.daysSince(all), machine: deps.repository.machineSince(all) });
  });
  return { routes, reset: () => deps.record.restart() };
}
