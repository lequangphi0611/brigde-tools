import { Hono } from "hono";
import { z } from "zod";
import type { ChangeSignals } from "../../../shared/ports/change-signals.port.ts";
import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { AllowedWorkspaceRepository } from "../contexts/catchup/application/allowed-workspace-repository.port.ts";
import type { MemoRepository } from "../contexts/catchup/application/memo-repository.port.ts";
import { CATCHUP_MEMO_TOPIC, type MemoRuns } from "../contexts/catchup/application/memo-runs.ts";
import { CATCHUP_AI_FAIL_REASONS, type FakeCatchupAiControl } from "./fake-catchup-ai.ts";
import type { FakeSlackGateway } from "./fake-slack-gateway.ts";
import { seededAiCalls, seededResult, seedMemoSchema } from "./seed-memo.ts";

/** Đồ giả của Slack Catchup mà harness điều khiển (174f). */
export interface SlackCatchupHarnessDeps {
  readonly slack: FakeSlackGateway;
  /** AI giả của memo (176f). */
  readonly ai: FakeCatchupAiControl;
  readonly memoRuns: Pick<MemoRuns, "stopIn">;
  /** Chỉ để gieo memo: gián đoạn (176f), đã có kết quả (177f). */
  readonly memos: Pick<MemoRepository, "create" | "finish" | "addAiCalls">;
  readonly signals: Pick<ChangeSignals, "signal">;
  readonly workspaces: Pick<AllowedWorkspaceRepository, "list">;
  readonly userIdOf: (username: string) => number | null;
  readonly clock: Clock;
}

export interface SlackCatchupHarness {
  /** Mount ở `/__test__/slack-catchup`. */
  readonly routes: Hono;
  /** Phần của `/__test__/reset` chạy TRƯỚC khi xoá bảng: dừng memo đang chạy (danh sách workspace còn thì mới dừng được). */
  stopMemos(): Promise<void>;
  /** Phần của `/__test__/reset`: Slack giả về `FAKE_SLACK_WORKSPACES`, thả mọi hold, xoá lỗi xếp hàng, sổ lời gọi và số đo AI giả. */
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
const channelIdSchema = z.string().regex(/^[A-Z0-9]{2,20}$/);
const failSchema = z.object({ failures: z.array(failureSchema).min(1).max(20), token: z.string().min(1).max(512).optional(), channelId: channelIdSchema.optional() }).strict();
const holdSchema = z.object({ channelId: channelIdSchema }).strict();
const aiFailSchema = z
  .object({ failures: z.array(z.object({ reason: z.enum(CATCHUP_AI_FAIL_REASONS), retryAfterSec: z.number().int().min(0).max(3_600).optional() }).strict()).min(1).max(20) })
  .strict();
const interruptedSchema = z
  .object({
    username: z.string().min(1).max(100).optional(),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    channels: z.array(z.object({ workspaceId: z.number().int().positive(), channelId: channelIdSchema }).strict()).min(1).max(5),
  })
  .strict();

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

/** Admin mặc định mà `/reset` tạo lại (029). */
const DEFAULT_USERNAME = "fake-user";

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
    const { failures, token, channelId } = body.data;
    if (token !== undefined && !deps.slack.holds(token)) return c.json({ error: "unknown_token" }, 404);
    if (channelId !== undefined) deps.slack.failNextForChannel(channelId, token, ...failures);
    else if (token !== undefined) deps.slack.failNextFor(token, ...failures);
    else deps.slack.failNext(...failures);
    return c.json({ ok: true });
  });
  r.post("/slack/channels", async (c) => {
    const body = channelsSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    return deps.slack.setChannels(body.data.token, body.data.channels) ? c.json({ ok: true }) : c.json({ error: "unknown_token" }, 404);
  });
  r.get("/slack", (c) => c.json({ authTests: deps.slack.calls.filter((x) => x.method === "auth.test" && x.withToken).length }));
  r.post("/slack/hold", async (c) => {
    const body = holdSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    deps.slack.holdChannel(body.data.channelId);
    return c.json({ ok: true });
  });
  r.post("/slack/release", (c) => {
    deps.slack.release();
    return c.json({ ok: true });
  });
  r.post("/ai/hold", (c) => {
    deps.ai.hold();
    return c.json({ ok: true });
  });
  r.post("/ai/release", (c) => {
    deps.ai.release();
    return c.json({ ok: true });
  });
  r.post("/ai/fail", async (c) => {
    const body = aiFailSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    deps.ai.fail(...body.data.failures);
    return c.json({ ok: true });
  });
  r.get("/ai", (c) => c.json(deps.ai.stats()));
  r.post("/memos/interrupted", async (c) => {
    const body = interruptedSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const { username = DEFAULT_USERNAME, from, to } = body.data;
    const userId = deps.userIdOf(username);
    if (userId === null) return c.json({ error: "unknown_user" }, 404);
    const workspaces = new Map(deps.workspaces.list().map((w) => [w.id, w]));
    const channels = [];
    for (const [i, { workspaceId, channelId }] of body.data.channels.entries()) {
      const workspace = workspaces.get(workspaceId);
      if (workspace === undefined) return c.json({ error: "unknown_workspace" }, 404);
      const channel = deps.slack.channelOf(channelId);
      if (channel === undefined) return c.json({ error: "unknown_channel" }, 404);
      channels.push({ label: `ch${i + 1}`, workspaceId, workspaceName: workspace.name, workspaceHost: workspace.host, channelId, name: channel.name, isPrivate: channel.isPrivate });
    }
    const id = deps.memos.create({ userId, from, to, callNames: [], channels, createdAt: deps.clock.now().toISOString() });
    return c.json({ ok: true, id });
  });
  r.post("/memos", async (c) => {
    const body = seedMemoSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const { username = DEFAULT_USERNAME, from, to, status, reason = null } = body.data;
    const userId = deps.userIdOf(username);
    if (userId === null) return c.json({ error: "unknown_user" }, 404);
    const workspaces = new Map(deps.workspaces.list().map((w) => [w.id, w]));
    const channels = [];
    for (const [i, { workspaceId, channelId, name }] of body.data.channels.entries()) {
      const workspace = workspaces.get(workspaceId);
      if (workspace === undefined) return c.json({ error: "unknown_workspace" }, 404);
      const channel = deps.slack.channelOf(channelId);
      if (channel === undefined && name === undefined) return c.json({ error: "unknown_channel" }, 404);
      channels.push({ label: `ch${i + 1}`, workspaceId, workspaceName: workspace.name, workspaceHost: workspace.host, channelId, name: name ?? channel!.name, isPrivate: channel?.isPrivate ?? false });
    }
    const at = deps.clock.now().toISOString();
    let id: number;
    try {
      id = deps.memos.create({ userId, from, to, callNames: [], channels, createdAt: at });
    } catch (e) {
      if (e instanceof Error && e.message.includes("UNIQUE")) return c.json({ error: "memo_running" }, 409);
      throw e;
    }
    const result = seededResult(body.data);
    deps.memos.finish(id, { status, reason, finishedAt: at, ...result });
    deps.memos.addAiCalls(id, seededAiCalls(body.data));
    deps.signals.signal([CATCHUP_MEMO_TOPIC], { userId });
    return c.json({ ok: true, id });
  });
  return {
    routes: r,
    stopMemos: async () => {
      for (const workspace of deps.workspaces.list()) deps.memoRuns.stopIn(workspace.id);
      // Để lần chạy vừa bị cắt kết thúc hẳn trước khi bảng bị xoá: id memo bắt đầu lại từ đầu, số đo cũ không được rơi vào memo sau.
      await new Promise<void>((resolve) => setImmediate(resolve));
    },
    reset: () => {
      deps.slack.reset();
      deps.ai.reset();
    },
  };
}
