import type { Context } from "hono";
import { z } from "zod";
import { jsonBodyOf, type ApiRouter } from "../../../server/api-route.ts";
import type { CatchupChannels } from "../contexts/catchup/application/catchup-channels.ts";
import { catchupRouteHandler, type RouteHandlerDeps } from "./route-handler.ts";
import { MAX_CATCHUP_BODY_BYTES, SLACK_CATCHUP_TOOL } from "./slack-catchup-api.ts";

export interface CatchupChannelsApiDeps extends RouteHandlerDeps {
  readonly catchupChannels: CatchupChannels;
}

const selectionBodySchema = z
  .object({
    channels: z.array(z.object({ workspaceId: z.number().int().positive(), channelId: z.string() }).strict()),
    from: z.string(),
    to: z.string(),
  })
  .strict();

/** Danh sách channel và kiểm lựa chọn (175): chỉ bằng token của chính người gọi. Cả hai route đều hỏi Slack; tên channel không vào log. */
export function registerCatchupChannelsApi(api: ApiRouter, deps: CatchupChannelsApiDeps, actorOf: (c: Context) => number): void {
  const base = `/api/${SLACK_CATCHUP_TOOL}`;
  const tool = SLACK_CATCHUP_TOOL;
  const handle = catchupRouteHandler(deps);

  api.route("GET", `${base}/channels`, { tool, access: "read" }, handle("channels", async (c) => c.json(await deps.catchupChannels.list(actorOf(c), { signal: c.req.raw.signal }))));

  api.route("POST", `${base}/selection/check`, { tool, access: "self", maxBodyBytes: MAX_CATCHUP_BODY_BYTES }, handle("check_selection", async (c) => {
    const body = selectionBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const result = await deps.catchupChannels.checkSelection(actorOf(c), body.data, { signal: c.req.raw.signal });
    return result.ok ? c.json({ selection: result.selection }) : c.json({ error: "selection_invalid", problem: result.problem }, 422);
  }));
}
