import type { Context } from "hono";
import { z } from "zod";
import type { RecordUsage } from "../../contexts/monitoring/application/record-usage.ts";
import { projectScopeOf } from "../../contexts/identity-access/domain/tool-access.ts";
import { jsonBodyOf, type ApiAfterWrite, type ApiRouter } from "../api-route.ts";
import { currentUserOf, userAccessOf } from "../identity/current-user.ts";
import { USAGE_TOOLS } from "../tool-catalog.ts";

/** Phần của `Deps` mà số đo lượt dùng cần (220). */
export interface UsageApiDeps {
  readonly record: Pick<RecordUsage, "execute">;
}

/** Đường của route báo mở màn hình; `route-signals.ts` dùng chung hằng này để không phát tín hiệu đẩy. */
export const USAGE_PATH = "/api/usage";
/** Thân chỉ có một id tool. */
export const USAGE_MAX_BODY_BYTES = 256;

/** `strict`: người dùng và ngày luôn lấy từ phiên và đồng hồ server, gửi kèm là `invalid_input`. */
const openedSchema = z.object({ tool: z.string().refine((t) => USAGE_TOOLS.includes(t)) }).strict();

/**
 * `POST /api/usage { tool }` (220): web báo người dùng vừa mở một màn hình của tool lúc tab đang hiện. Tool người gọi không được cấp thì
 * bỏ qua, vẫn 200: quyền có thể vừa bị thu hồi, web không cần biết. Ghi hỏng cũng 200 (`RecordUsage` không ném).
 */
export function registerUsageApi(api: ApiRouter, deps: UsageApiDeps): void {
  api.route("POST", USAGE_PATH, { tool: "app", access: "self", maxBodyBytes: USAGE_MAX_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const user = currentUserOf(c);
    const access = userAccessOf(c);
    if (!user || !access) return c.json({ error: "unauthenticated" }, 401);
    const parsed = openedSchema.safeParse(await jsonBodyOf(c));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const { tool } = parsed.data;
    if (projectScopeOf(access, tool) !== null) deps.record.execute({ userId: user.userId, tool, kind: "open" });
    return c.json({ ok: true });
  });
}

/**
 * Đếm lượt thao tác (220): route ghi 2xx của tool có đo, trừ route khai `notUserAction`. Route của `app` và `admin` không thuộc
 * `USAGE_TOOLS` nên không tính.
 */
export function createUsageActions(deps: UsageApiDeps): ApiAfterWrite {
  return (c, route) => {
    if (route.notUserAction || !USAGE_TOOLS.includes(route.tool)) return;
    const user = currentUserOf(c);
    if (user) deps.record.execute({ userId: user.userId, tool: route.tool, kind: "action" });
  };
}
