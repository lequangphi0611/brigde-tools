import type {
  SlackAuthInfo,
  SlackCallFailure,
  SlackCallOptions,
  SlackChannel,
  SlackGateway,
  SlackHistoryQuery,
  SlackMessage,
  SlackPage,
  SlackRepliesQuery,
  SlackResult,
  SlackUnreachableReason,
  SlackUser,
  SlackUserToken,
} from "../shared/ports/slack-gateway.port.ts";

/** Một tin trong dữ liệu giả: tin gốc kèm trả lời (nếu có). `replyCount`, `latestReply` tự tính trừ khi `omitLatestReply`. */
export interface FakeSlackRoot {
  readonly ts: string;
  readonly text?: string;
  readonly userId?: string;
  readonly subtype?: string;
  readonly replies?: ReadonlyArray<{ readonly ts: string; readonly text?: string; readonly userId?: string }>;
  readonly omitLatestReply?: boolean;
}

export interface FakeSlackChannelData extends SlackChannel {
  readonly roots: readonly FakeSlackRoot[];
}

export interface FakeSlackWorkspace {
  /** Token duy nhất Slack giả chấp nhận; token khác → `invalid_auth`. */
  readonly token: string;
  readonly auth: Omit<SlackAuthInfo, "scopes">;
  readonly scopes: readonly string[] | null;
  readonly channels: readonly FakeSlackChannelData[];
  /** Số tin tối đa Slack giả trả mỗi trang (mặc định 1000). */
  readonly maxPerCall?: number;
  /** Tên hiển thị theo mã người (147, `users.info`); mã không có → `user_not_found`; giá trị `null` = người không có tên. */
  readonly users?: Readonly<Record<string, string | null>>;
}

export interface FakeSlackCall {
  readonly method: "auth.test" | "users.conversations" | "conversations.history" | "conversations.replies" | "users.info";
  readonly withToken: boolean;
  readonly channelId?: string;
}

/**
 * Slack giả trong bộ nhớ (145): chỉ đọc như port. Ghi lại mọi lời gọi (method, có token không, channel) để test kiểm "chỉ đọc channel
 * đã chọn". Điều khiển: `unreachable`, `failNext` (xếp hàng lỗi cho các lời gọi kế tiếp, kể cả `rate_limited`).
 */
export class FakeSlackGateway implements SlackGateway {
  readonly calls: FakeSlackCall[] = [];
  unreachable: SlackUnreachableReason | null = null;
  private readonly queued: SlackCallFailure[] = [];

  constructor(private workspace: FakeSlackWorkspace) {}

  setWorkspace(workspace: FakeSlackWorkspace): void {
    this.workspace = workspace;
  }

  /** Các lời gọi kế tiếp (mọi method) lần lượt trả các lỗi này. */
  failNext(...failures: SlackCallFailure[]): void {
    this.queued.push(...failures);
  }

  async probe(_opts: SlackCallOptions): Promise<SlackResult<{ readonly reachable: true }>> {
    const pre = this.before({ method: "auth.test", withToken: false });
    return pre ?? { ok: true, value: { reachable: true } };
  }

  async authTest(token: SlackUserToken, _opts: SlackCallOptions): Promise<SlackResult<SlackAuthInfo>> {
    const pre = this.before({ method: "auth.test", withToken: true }) ?? this.checkToken(token);
    return pre ?? { ok: true, value: { ...this.workspace.auth, scopes: this.workspace.scopes } };
  }

  async listMyChannels(token: SlackUserToken, cursor: string | null, _opts: SlackCallOptions): Promise<SlackResult<SlackPage<SlackChannel>>> {
    const pre = this.before({ method: "users.conversations", withToken: true }) ?? this.checkToken(token);
    if (pre) return pre;
    const all = this.workspace.channels.map(({ id, name, isPrivate, isOrgShared, isExtShared }) => ({ id, name, isPrivate, isOrgShared, isExtShared }));
    return { ok: true, value: page(all, cursor, 2) };
  }

  async history(token: SlackUserToken, query: SlackHistoryQuery, _opts: SlackCallOptions): Promise<SlackResult<SlackPage<SlackMessage>>> {
    const pre = this.before({ method: "conversations.history", withToken: true, channelId: query.channelId }) ?? this.checkToken(token);
    if (pre) return pre;
    const channel = this.workspace.channels.find((c) => c.id === query.channelId);
    if (!channel) return { ok: false, failure: { kind: "slack_error", code: "channel_not_found" } };
    const roots = channel.roots
      .filter((r) => within(r.ts, query.oldest, query.latest))
      .sort((a, b) => Number(b.ts) - Number(a.ts))
      .map(rootMessage);
    return { ok: true, value: page(roots, query.cursor, this.limitOf(query.limit)) };
  }

  async replies(token: SlackUserToken, query: SlackRepliesQuery, _opts: SlackCallOptions): Promise<SlackResult<SlackPage<SlackMessage>>> {
    const pre = this.before({ method: "conversations.replies", withToken: true, channelId: query.channelId }) ?? this.checkToken(token);
    if (pre) return pre;
    const channel = this.workspace.channels.find((c) => c.id === query.channelId);
    if (!channel) return { ok: false, failure: { kind: "slack_error", code: "channel_not_found" } };
    const root = channel.roots.find((r) => r.ts === query.threadTs);
    if (!root) return { ok: false, failure: { kind: "slack_error", code: "thread_not_found" } };
    const items: SlackMessage[] = [
      rootMessage(root),
      ...(root.replies ?? [])
        .filter((r) => within(r.ts, query.oldest, query.latest))
        .sort((a, b) => Number(a.ts) - Number(b.ts))
        .map((r) => ({ ts: r.ts, threadTs: root.ts, replyCount: 0, latestReply: null, userId: r.userId ?? null, subtype: null, text: r.text ?? "" })),
    ];
    return { ok: true, value: page(items, query.cursor, this.limitOf(query.limit)) };
  }

  async userInfo(token: SlackUserToken, userId: string, _opts: SlackCallOptions): Promise<SlackResult<SlackUser>> {
    const pre = this.before({ method: "users.info", withToken: true }) ?? this.checkToken(token);
    if (pre) return pre;
    const users = this.workspace.users ?? {};
    if (!Object.prototype.hasOwnProperty.call(users, userId)) return { ok: false, failure: { kind: "slack_error", code: "user_not_found" } };
    return { ok: true, value: { id: userId, name: users[userId] ?? null } };
  }

  private limitOf(requested: number): number {
    return Math.max(1, Math.min(requested, this.workspace.maxPerCall ?? 1000));
  }

  private before(call: FakeSlackCall): { ok: false; failure: SlackCallFailure } | null {
    this.calls.push(call);
    if (this.unreachable) return { ok: false, failure: { kind: "unreachable", reason: this.unreachable } };
    const next = this.queued.shift();
    return next ? { ok: false, failure: next } : null;
  }

  private checkToken(token: SlackUserToken): { ok: false; failure: SlackCallFailure } | null {
    return token === this.workspace.token ? null : { ok: false, failure: { kind: "slack_error", code: "invalid_auth" } };
  }
}

function within(ts: string, oldest: string, latest: string): boolean {
  const t = Number(ts);
  return t > Number(oldest) && t < Number(latest);
}

function rootMessage(r: FakeSlackRoot): SlackMessage {
  const replies = r.replies ?? [];
  const latest = replies.reduce<string | null>((acc, x) => (acc === null || Number(x.ts) > Number(acc) ? x.ts : acc), null);
  return {
    ts: r.ts,
    threadTs: replies.length > 0 ? r.ts : null,
    replyCount: replies.length,
    latestReply: r.omitLatestReply ? null : latest,
    userId: r.userId ?? null,
    subtype: r.subtype ?? null,
    text: r.text ?? "",
  };
}

/** Phân trang bằng vị trí; cursor là chuỗi số vị trí kế tiếp. */
function page<T>(all: readonly T[], cursor: string | null, limit: number): SlackPage<T> {
  const from = cursor === null ? 0 : Number(cursor);
  const items = all.slice(from, from + limit);
  const next = from + limit < all.length ? String(from + limit) : null;
  return { items, nextCursor: next, hasMore: next !== null };
}
