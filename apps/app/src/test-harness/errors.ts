import { Hono } from "hono";
import type { ErrorLogRepository } from "../contexts/monitoring/application/error-log-repository.port.ts";
import type { RecordErrors } from "../contexts/monitoring/application/record-errors.ts";
import { VN_DATE_MIN, type VnDate } from "../shared/vn-date.ts";

export interface ErrorsHarness {
  readonly routes: Hono;
  reset(): void;
}

/**
 * Harness sổ lỗi (221). Chỉ lắp ở nhánh fake. `GET /__test__/errors` ghi ngay các lỗi đang chờ rồi trả `{ events: [{ day, userId, tool, kind, code,
 * source, firstAt, lastAt, count }], days: [{ day, userId, tool, kind, code, count }] }`, mới nhất trước: lỗi chưa có màn hình nào nên e2e đọc ở đây.
 */
export function errorsHarness(deps: { record: Pick<RecordErrors, "flush" | "restart">; repository: Pick<ErrorLogRepository, "eventsSince" | "daysSince"> }): ErrorsHarness {
  const routes = new Hono();
  const all = VN_DATE_MIN as VnDate;
  routes.get("/", (c) => {
    deps.record.flush();
    return c.json({ events: deps.repository.eventsSince(all), days: deps.repository.daysSince(all) });
  });
  return { routes, reset: () => deps.record.restart() };
}
