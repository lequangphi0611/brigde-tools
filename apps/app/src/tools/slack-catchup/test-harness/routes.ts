import { Hono } from "hono";
import { z } from "zod";
import type { FakeSlackGateway } from "./fake-slack-gateway.ts";

/** Đồ giả của Slack Catchup mà harness điều khiển (174f). */
export interface SlackCatchupHarnessDeps {
  readonly slack: FakeSlackGateway;
}

export interface SlackCatchupHarness {
  /** Mount ở `/__test__/slack-catchup`. */
  readonly routes: Hono;
  /** Phần của `/__test__/reset`: Slack giả về `FAKE_SLACK_WORKSPACES`, xoá lỗi xếp hàng và sổ lời gọi. */
  reset(): void;
}

const workspaceSchema = z
  .object({
    token: z.string().min(1).max(512),
    scopes: z.array(z.string().min(1).max(100)).max(50).nullable().optional(),
    url: z.string().max(300).nullable().optional(),
    enterpriseId: z.string().max(100).nullable().optional(),
    isEnterpriseInstall: z.boolean().optional(),
  })
  .strict();

const failureSchema = z.union([
  z.object({ kind: z.literal("slack_error"), code: z.string().regex(/^[a-z0-9_]{1,40}$/) }).strict(),
  z.object({ kind: z.literal("rate_limited"), retryAfterSec: z.number().int().min(0).nullable() }).strict(),
  z.object({ kind: z.literal("http_status"), status: z.number().int().min(100).max(599) }).strict(),
  z.object({ kind: z.literal("redirected") }).strict(),
  z.object({ kind: z.literal("bad_response") }).strict(),
  z.object({ kind: z.literal("unreachable"), reason: z.enum(["dns", "refused", "timeout", "tls", "reset", "proxy", "network"]) }).strict(),
]);
const failSchema = z.object({ failures: z.array(failureSchema).min(1).max(20), token: z.string().min(1).max(512).optional() }).strict();

const channelSchema = z
  .object({
    id: z.string().regex(/^[A-Z0-9]{2,20}$/),
    name: z.string().max(100),
    isPrivate: z.boolean().optional(),
    isOrgShared: z.boolean().optional(),
    isExtShared: z.boolean().nullable().optional(),
  })
  .strict();
/** Hơn 100 channel là `too_many_channels` (2 channel mỗi trang, dừng ở 50 trang) nên trần phải cao hơn thế. */
const channelsSchema = z.object({ token: z.string().min(1).max(512), channels: z.array(channelSchema).max(200) }).strict();

/** Không route nào trả token. Không phát tín hiệu đẩy: chỉ đổi đồ giả, app chỉ thấy khi người dùng thao tác. */
export function slackCatchupHarness(deps: SlackCatchupHarnessDeps): SlackCatchupHarness {
  const r = new Hono();
  r.post("/slack/workspace", async (c) => {
    const body = workspaceSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const { token, ...changes } = body.data;
    return deps.slack.amendAuth(token, changes) ? c.json({ ok: true }) : c.json({ error: "unknown_token" }, 404);
  });
  r.post("/slack/fail", async (c) => {
    const body = failSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const { failures, token } = body.data;
    if (token === undefined) deps.slack.failNext(...failures);
    else if (deps.slack.holds(token)) deps.slack.failNextFor(token, ...failures);
    else return c.json({ error: "unknown_token" }, 404);
    return c.json({ ok: true });
  });
  r.post("/slack/channels", async (c) => {
    const body = channelsSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    return deps.slack.setChannels(body.data.token, body.data.channels) ? c.json({ ok: true }) : c.json({ error: "unknown_token" }, 404);
  });
  r.get("/slack", (c) => c.json({ authTests: deps.slack.calls.filter((x) => x.method === "auth.test" && x.withToken).length }));
  return { routes: r, reset: () => deps.slack.reset() };
}
