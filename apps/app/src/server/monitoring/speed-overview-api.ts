import type { Context } from "hono";
import type { GetSpeedOverview } from "../../contexts/monitoring/application/speed-overview.ts";
import type { SpeedThresholdSetting } from "../../contexts/monitoring/application/speed-thresholds.ts";
import { parseSpeedThresholds } from "../../contexts/monitoring/domain/bottleneck.ts";
import { jsonBodyOf, type ApiRouter } from "../api-route.ts";

/** Phần của `Deps` mà trang Tốc độ dùng (226). */
export interface SpeedOverviewApiDeps {
  readonly overview: Pick<GetSpeedOverview, "execute">;
  readonly thresholds: Pick<SpeedThresholdSetting, "write">;
}

export const SPEED_THRESHOLDS_MAX_BODY_BYTES = 256;

/** Route của trang Tốc độ (226): có tên người bị sự cố ảnh hưởng nên chỉ admin, không cache, không log. */
export function registerSpeedOverviewApi(api: ApiRouter, deps: SpeedOverviewApiDeps): void {
  api.route("GET", "/api/admin/speed", { tool: "admin", access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    return c.json(deps.overview.execute());
  });

  api.route("PUT", "/api/admin/speed/thresholds", { tool: "admin", access: "write", maxBodyBytes: SPEED_THRESHOLDS_MAX_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const thresholds = parseSpeedThresholds(await jsonBodyOf(c));
    if (!thresholds) return c.json({ error: "invalid_input" }, 400);
    deps.thresholds.write(thresholds);
    return c.json(thresholds);
  });
}
