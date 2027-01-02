import type { Context } from "hono";
import type { GetDataOverview } from "../../contexts/monitoring/application/data-overview.ts";
import type { ApiRouter } from "../api-route.ts";

/** Phần của `Deps` mà trang Dữ liệu dùng (228). */
export interface DataOverviewApiDeps {
  readonly overview: Pick<GetDataOverview, "execute">;
}

/** Route của trang Dữ liệu (228): có tên người được xem board nên chỉ admin, không cache, không log. */
export function registerDataOverviewApi(api: ApiRouter, { overview }: DataOverviewApiDeps): void {
  api.route("GET", "/api/admin/data", { tool: "admin", access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    return c.json(overview.execute());
  });
}
