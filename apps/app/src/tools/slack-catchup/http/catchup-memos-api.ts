import type { Context } from "hono";
import { z } from "zod";
import { jsonBodyOf, type ApiRouter } from "../../../server/api-route.ts";
import type { MemoRuns } from "../contexts/catchup/application/memo-runs.ts";
import { catchupRouteHandler, type RouteHandlerDeps } from "./route-handler.ts";
import { MAX_CATCHUP_BODY_BYTES, SLACK_CATCHUP_TOOL, idParamOf } from "./slack-catchup-api.ts";

export interface CatchupMemosApiDeps extends RouteHandlerDeps {
  readonly memoRuns: MemoRuns;
}

const newMemoSchema = z
  .object({
    channels: z.array(z.object({ workspaceId: z.number().int().positive(), channelId: z.string() }).strict()),
    from: z.string(),
    to: z.string(),
    callNames: z.array(z.string()).default([]),
  })
  .strict();
const emptyBodySchema = z.object({}).strict();

const START_STATUS = { invalid_call_names: 400, memo_running: 409, request_closed: 409, ai_unavailable: 409, selection_invalid: 422, slack_check_failed: 422 } as const;
const CANCEL_STATUS = { memo_not_found: 404, memo_not_running: 409 } as const;
const DELETE_STATUS = { memo_not_found: 404, memo_running: 409 } as const;

/** Tạo, theo dõi, huỷ (176), đọc và xoá memo (177): chỉ memo của chính người gọi, admin khác cũng nhận 404. Chỉ `GET …/memos/:id` trả nội dung. */
export function registerCatchupMemosApi(api: ApiRouter, deps: CatchupMemosApiDeps, actorOf: (c: Context) => number): void {
  const base = `/api/${SLACK_CATCHUP_TOOL}/memos`;
  const tool = SLACK_CATCHUP_TOOL;
  const self = { tool, access: "self", maxBodyBytes: MAX_CATCHUP_BODY_BYTES } as const;
  const { memoRuns } = deps;
  const handle = catchupRouteHandler(deps);

  api.route("GET", `${base}/latest`, { tool, access: "read" }, handle("latest_memo", (c) => c.json(memoRuns.latest(actorOf(c)))));
  api.route("GET", base, { tool, access: "read" }, handle("list_memos", (c) => c.json({ memos: memoRuns.list(actorOf(c)) })));
  // Sau `latest`: Hono chọn route theo thứ tự đăng ký.
  api.route("GET", `${base}/:id`, { tool, access: "read" }, handle("read_memo", (c) => {
    const found = memoRuns.read(actorOf(c), idParamOf(c, "id"));
    return found === null ? c.json({ error: "memo_not_found" }, 404) : c.json(found);
  }));

  api.route("POST", base, self, handle("create_memo", async (c) => {
    const body = newMemoSchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const { ok, ...result } = await memoRuns.start(actorOf(c), body.data, { signal: c.req.raw.signal });
    return "error" in result ? c.json(result, START_STATUS[result.error]) : c.json(result, 202);
  }));

  api.route("POST", `${base}/:id/cancel`, self, handle("cancel_memo", async (c) => {
    if (!emptyBodySchema.safeParse(await jsonBodyOf(c)).success) return c.json({ error: "invalid_input" }, 400);
    const result = memoRuns.cancel(actorOf(c), idParamOf(c, "id"));
    return result.ok ? c.json({ memo: result.memo }) : c.json({ error: result.error }, CANCEL_STATUS[result.error]);
  }));

  api.route("DELETE", `${base}/:id`, { tool, access: "self", bodyOptional: true }, handle("delete_memo", (c) => {
    const result = memoRuns.delete(actorOf(c), idParamOf(c, "id"));
    return result.ok ? c.json({ ok: true }) : c.json({ error: result.error }, DELETE_STATUS[result.error]);
  }));
}
