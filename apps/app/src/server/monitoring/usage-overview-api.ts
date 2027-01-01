import type { Context } from "hono";
import type { GetUsageOverview } from "../../contexts/monitoring/application/usage-overview.ts";
import type { UsageThresholdSetting } from "../../contexts/monitoring/application/usage-thresholds.ts";
import { parseUsageThresholds } from "../../contexts/monitoring/domain/usage-status.ts";
import { jsonBodyOf, type ApiRouter } from "../api-route.ts";

/** Phần của `Deps` mà trang Mức sử dụng dùng (224). */
export interface UsageOverviewApiDeps {
  readonly overview: Pick<GetUsageOverview, "execute">;
  readonly thresholds: Pick<UsageThresholdSetting, "write">;
}

export const THRESHOLDS_MAX_BODY_BYTES = 256;

/** Route của trang Mức sử dụng (224): số liệu theo người nên chỉ admin, không cache, không log. */
export function registerUsageOverviewApi(api: ApiRouter, deps: UsageOverviewApiDeps): void {
  api.route("GET", "/api/admin/usage", { tool: "admin", access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    return c.json(deps.overview.execute());
  });

  api.route("PUT", "/api/admin/usage/thresholds", { tool: "admin", access: "write", maxBodyBytes: THRESHOLDS_MAX_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const thresholds = parseUsageThresholds(await jsonBodyOf(c));
    if (!thresholds) return c.json({ error: "invalid_input" }, 400);
    deps.thresholds.write(thresholds);
    return c.json(thresholds);
  });
}
