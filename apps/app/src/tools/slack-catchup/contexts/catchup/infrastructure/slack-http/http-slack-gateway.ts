import { z } from "zod";
import type {
  SlackAuthInfo,
  SlackCallOptions,
  SlackChannel,
  SlackGateway,
  SlackHistoryQuery,
  SlackMessage,
  SlackPage,
  SlackRepliesQuery,
  SlackResult,
  SlackUser,
  SlackUserToken,
} from "../../../../shared/ports/slack-gateway.port.ts";
import type { SlackReadMethod } from "../../domain/slack-read-methods.ts";
import { callSlackWebApi, type SlackFetch } from "./slack-web-api.ts";

/**
 * Adapter thật của `SlackGateway` (170, ADR-0070) qua `fetch` của Node (không thêm dependency). Chỉ composition root dựng (L19).
 * Đọc dạng JSON của Slack bằng zod không chặt (Slack thêm trường mới không làm hỏng); sai dạng → `bad_response`.
 */
const optionalString = z.string().nullish();

const authSchema = z.object({
  url: optionalString,
  team_id: optionalString,
  user_id: optionalString,
  enterprise_id: optionalString,
  is_enterprise_install: z.boolean().nullish(),
});

const metadataSchema = z.object({ next_cursor: z.string().nullish() }).nullish();

const channelSchema = z.object({
  id: z.string(),
  name: z.string().nullish(),
  is_private: z.boolean().nullish(),
  is_org_shared: z.boolean().nullish(),
  is_ext_shared: z.boolean().nullish(),
});

const channelPageSchema = z.object({ channels: z.array(channelSchema), response_metadata: metadataSchema });

const messageSchema = z.object({
  ts: z.string(),
  thread_ts: z.string().nullish(),
  reply_count: z.number().int().nonnegative().nullish(),
  latest_reply: z.string().nullish(),
  user: z.string().nullish(),
  subtype: z.string().nullish(),
  text: z.string().nullish(),
});

const messagePageSchema = z.object({ messages: z.array(messageSchema), has_more: z.boolean().nullish(), response_metadata: metadataSchema });

const userSchema = z.object({
  user: z.object({
    id: z.string(),
    name: optionalString,
    real_name: optionalString,
    profile: z.object({ display_name: optionalString, real_name: optionalString }).nullish(),
  }),
});

/** Tên hiển thị: display name, rồi real name (hồ sơ hoặc gốc), rồi name; chỉ chuỗi có chữ. */
function displayNameOf(u: z.infer<typeof userSchema>["user"]): string | null {
  for (const c of [u.profile?.display_name, u.profile?.real_name, u.real_name, u.name]) {
    if (typeof c === "string" && c.trim() !== "") return c.trim();
  }
  return null;
}

function cursorOf(meta: z.infer<typeof metadataSchema>): string | null {
  const c = meta?.next_cursor;
  return typeof c === "string" && c !== "" ? c : null;
}

function toMessage(m: z.infer<typeof messageSchema>): SlackMessage {
  return {
    ts: m.ts,
    threadTs: m.thread_ts ?? null,
    replyCount: m.reply_count ?? 0,
    latestReply: m.latest_reply ?? null,
    userId: m.user ?? null,
    subtype: m.subtype ?? null,
    text: m.text ?? "",
  };
}

export interface HttpSlackGatewayOptions {
  readonly fetch?: SlackFetch;
}

export class HttpSlackGateway implements SlackGateway {
  private readonly fetchImpl: SlackFetch;

  constructor(options: HttpSlackGatewayOptions = {}) {
    this.fetchImpl = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  }

  async probe(opts: SlackCallOptions): Promise<SlackResult<{ readonly reachable: true }>> {
    const r = await this.call("auth.test", null, {}, opts);
    if (r.ok || r.failure.kind === "slack_error") return { ok: true, value: { reachable: true } };
    return r;
  }

  async authTest(token: SlackUserToken, opts: SlackCallOptions): Promise<SlackResult<SlackAuthInfo>> {
    const r = await this.call("auth.test", token, {}, opts);
    if (!r.ok) return r;
    const parsed = authSchema.safeParse(r.body);
    if (!parsed.success) return { ok: false, failure: { kind: "bad_response" } };
    const a = parsed.data;
    return {
      ok: true,
      value: {
        url: a.url ?? null,
        teamId: a.team_id ?? null,
        userId: a.user_id ?? null,
        enterpriseId: a.enterprise_id ?? null,
        isEnterpriseInstall: a.is_enterprise_install ?? false,
        scopes: r.scopes,
      },
    };
  }

  async listMyChannels(token: SlackUserToken, cursor: string | null, opts: SlackCallOptions): Promise<SlackResult<SlackPage<SlackChannel>>> {
    const params: Record<string, string> = { types: "public_channel,private_channel", exclude_archived: "true", limit: "200" };
    if (cursor !== null) params["cursor"] = cursor;
    const r = await this.call("users.conversations", token, params, opts);
    if (!r.ok) return r;
    const parsed = channelPageSchema.safeParse(r.body);
    if (!parsed.success) return { ok: false, failure: { kind: "bad_response" } };
    const next = cursorOf(parsed.data.response_metadata);
    const items = parsed.data.channels.map((c) => ({
      id: c.id,
      name: c.name ?? "",
      isPrivate: c.is_private ?? false,
      isOrgShared: c.is_org_shared ?? false,
      // Không suy ra từ cờ khác: thiếu cờ này thì nơi gọi phải chặn channel, không đoán (176 AC-3).
      isExtShared: c.is_ext_shared ?? null,
    }));
    return { ok: true, value: { items, nextCursor: next, hasMore: next !== null } };
  }

  history(token: SlackUserToken, query: SlackHistoryQuery, opts: SlackCallOptions): Promise<SlackResult<SlackPage<SlackMessage>>> {
    return this.messages("conversations.history", token, { channel: query.channelId }, query, opts);
  }

  replies(token: SlackUserToken, query: SlackRepliesQuery, opts: SlackCallOptions): Promise<SlackResult<SlackPage<SlackMessage>>> {
    return this.messages("conversations.replies", token, { channel: query.channelId, ts: query.threadTs }, query, opts);
  }

  async userInfo(token: SlackUserToken, userId: string, opts: SlackCallOptions): Promise<SlackResult<SlackUser>> {
    const r = await this.call("users.info", token, { user: userId }, opts);
    if (!r.ok) return r;
    const parsed = userSchema.safeParse(r.body);
    if (!parsed.success) return { ok: false, failure: { kind: "bad_response" } };
    return { ok: true, value: { id: parsed.data.user.id, name: displayNameOf(parsed.data.user) } };
  }

  private async messages(
    method: "conversations.history" | "conversations.replies",
    token: SlackUserToken,
    base: Record<string, string>,
    query: SlackHistoryQuery,
    opts: SlackCallOptions,
  ): Promise<SlackResult<SlackPage<SlackMessage>>> {
    const params: Record<string, string> = { ...base, oldest: query.oldest, latest: query.latest, inclusive: "false", limit: String(query.limit) };
    if (query.cursor !== null) params["cursor"] = query.cursor;
    const r = await this.call(method, token, params, opts);
    if (!r.ok) return r;
    const parsed = messagePageSchema.safeParse(r.body);
    if (!parsed.success) return { ok: false, failure: { kind: "bad_response" } };
    const next = cursorOf(parsed.data.response_metadata);
    return { ok: true, value: { items: parsed.data.messages.map(toMessage), nextCursor: next, hasMore: parsed.data.has_more ?? next !== null } };
  }

  private call(method: SlackReadMethod, token: SlackUserToken | null, params: Record<string, string>, opts: SlackCallOptions) {
    // `AbortSignal.timeout` chỉ nhận số nguyên ms (ném `ERR_OUT_OF_RANGE` với số lẻ); hạn tính từ `performance.now()` thường là số lẻ.
    const timeout = AbortSignal.timeout(Math.max(1, Math.ceil(opts.timeoutMs)));
    const signal = opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout;
    return callSlackWebApi(this.fetchImpl, method, token, params, signal);
  }
}
