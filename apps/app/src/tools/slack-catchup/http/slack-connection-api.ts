import type { Context } from "hono";
import { z } from "zod";
import { jsonBodyOf, type ApiRouter } from "../../../server/api-route.ts";
import { catchupLine } from "../contexts/catchup/application/catchup-line.ts";
import type { SlackConnections } from "../contexts/catchup/application/slack-connections.ts";
import { MAX_CATCHUP_BODY_BYTES, SLACK_CATCHUP_TOOL, workspaceIdOf } from "./slack-catchup-api.ts";

export interface SlackConnectionApiDeps {
  readonly slackConnections: SlackConnections;
  /** Request tới từ chính máy chạy app (socket loopback). */
  readonly isLocalRequest: (c: Context) => boolean;
  readonly log: (line: string) => void;
  readonly classifyStorageError: (e: unknown) => { sqliteCode?: number } | undefined;
}

const tokenBodySchema = z.object({ token: z.string() }).strict();
const emptyBodySchema = z.object({}).strict();

const SAVE_ERROR_STATUS = { token_not_user: 400, token_invalid: 400, workspace_not_found: 404, secret_store_unavailable: 500 } as const;
const UNUSABLE_STATUS = { workspace_not_found: 404, not_connected: 409, secret_unreadable: 409 } as const;

/**
 * Route Kết nối Slack (174): chỉ kết nối của chính người gọi (`read`, `self`; userId từ phiên). Token chỉ đi vào ở thân `PUT`, không route
 * nào trả token. Dán token chỉ từ máy chạy app (D-1): app LAN chạy HTTP nên token sẽ đi dạng rõ trên mạng.
 */
export function registerSlackConnectionApi(api: ApiRouter, deps: SlackConnectionApiDeps, actorOf: (c: Context) => number): void {
  const base = `/api/${SLACK_CATCHUP_TOOL}/connections`;
  const tool = SLACK_CATCHUP_TOOL;
  const self = { tool, access: "self", maxBodyBytes: MAX_CATCHUP_BODY_BYTES } as const;
  const { slackConnections } = deps;

  const handle = (op: string, run: (c: Context) => Response | Promise<Response>) => async (c: Context): Promise<Response> => {
    c.header("Cache-Control", "no-store");
    try {
      return await run(c);
    } catch (e) {
      deps.log(catchupLine.fail(op, deps.classifyStorageError(e)?.sqliteCode));
      return c.json({ error: "internal" }, 500);
    }
  };
  const view = (c: Context) => ({ canConnectHere: deps.isLocalRequest(c), connections: slackConnections.list(actorOf(c)) });

  api.route("GET", base, { tool, access: "read" }, handle("connections", (c) => c.json(view(c))));

  api.route("PUT", `${base}/:workspaceId`, self, handle("save_token", async (c) => {
    if (!deps.isLocalRequest(c)) return c.json({ error: "connect_local_only" }, 403);
    const body = tokenBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const result = await slackConnections.save(actorOf(c), workspaceIdOf(c, "workspaceId"), body.data.token, { signal: c.req.raw.signal });
    if (result.ok) return c.json(view(c));
    if (result.error === "slack_check_failed") return c.json({ error: result.error, check: result.check }, 422);
    return c.json({ error: result.error }, SAVE_ERROR_STATUS[result.error]);
  }));

  api.route("POST", `${base}/:workspaceId/check`, self, handle("check_token", async (c) => {
    if (!emptyBodySchema.safeParse(await jsonBodyOf(c)).success) return c.json({ error: "invalid_input" }, 400);
    const result = await slackConnections.check(actorOf(c), workspaceIdOf(c, "workspaceId"), { signal: c.req.raw.signal });
    if (result.kind === "unusable") return c.json({ error: result.reason }, UNUSABLE_STATUS[result.reason]);
    return c.json({ ...view(c), check: result.kind === "ok" ? { ok: true } : { ok: false, ...result.failure } });
  }));

  api.route("DELETE", `${base}/:workspaceId`, { tool, access: "self", bodyOptional: true }, handle("delete_token", (c) => {
    const result = slackConnections.remove(actorOf(c), workspaceIdOf(c, "workspaceId"));
    return result.ok ? c.json(view(c)) : c.json({ error: result.error }, 404);
  }));
}
