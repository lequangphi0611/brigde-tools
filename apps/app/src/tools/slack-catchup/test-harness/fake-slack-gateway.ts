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
  /** Token của workspace này; token không thuộc workspace giả nào → `invalid_auth`. */
  readonly token: string;
  readonly auth: Omit<SlackAuthInfo, "scopes">;
  readonly scopes: readonly string[] | null;
  readonly channels: readonly FakeSlackChannelData[];
  /** Số tin tối đa Slack giả trả mỗi trang (mặc định 1000). */
  readonly maxPerCall?: number;
  /** Tên hiển thị theo mã người (172, `users.info`); mã không có → `user_not_found`; giá trị `null` = người không có tên. */
  readonly users?: Readonly<Record<string, string | null>>;
}

export interface FakeSlackCall {
  readonly method: "auth.test" | "users.conversations" | "conversations.history" | "conversations.replies" | "users.info";
  readonly withToken: boolean;
  readonly channelId?: string;
}

/** Phần của câu trả lời `auth.test` mà harness đổi được (174f); `scopes: null` = không đọc được quyền. */
export type FakeSlackAuthChanges = {
  readonly [K in "url" | "enterpriseId" | "isEnterpriseInstall" | "scopes"]?: SlackAuthInfo[K] | undefined;
};

/** Một channel mà harness đặt cho workspace giả (175f): khoá vắng = công khai, không dùng chung; `isExtShared: null` = Slack không nói rõ. */
export interface FakeSlackChannelChange {
  readonly id: string;
  readonly name: string;
  readonly isPrivate?: boolean | undefined;
  readonly isOrgShared?: boolean | undefined;
  readonly isExtShared?: boolean | null | undefined;
}

const INVALID_AUTH: { readonly ok: false; readonly failure: SlackCallFailure } = { ok: false, failure: { kind: "slack_error", code: "invalid_auth" } };

const READ_SCOPES = ["channels:read", "groups:read", "channels:history", "groups:history", "users:read", "identify"];

const fakeChannel = (id: string, name: string, over: Partial<FakeSlackChannelData> = {}): FakeSlackChannelData => ({ id, name, isPrivate: false, isOrgShared: false, isExtShared: false, roots: [], ...over });

/** 09:00 ngày 24/11/2026 giờ VN: một tuần trước giờ mặc định của đồng hồ giả. Mọi tin giả nằm trong ngày này và ngày sau. */
const FAKE_DAY_START = 1_795_485_600;
const fakeTs = (minute: number): string => `${FAKE_DAY_START + minute * 60}.000100`;
/** Tin của một channel dự án (176): một thread chờ người đọc, một thread đã chốt, một tin lẻ ngày sau. */
const fakeRoots = (reader: string, peer: string): readonly FakeSlackRoot[] => [
  { ts: fakeTs(0), userId: peer, text: `<@${reader}> duyệt giúp bản thiết kế trước thứ Sáu nhé`, replies: [{ ts: fakeTs(12), userId: peer, text: "Bản mới nhất ở trong thư mục chung" }] },
  { ts: fakeTs(60), userId: peer, text: "Dời ngày phát hành được không?", replies: [{ ts: fakeTs(75), userId: peer, text: "Chốt dời sang ngày 5/12" }] },
  { ts: fakeTs(1_500), userId: peer, text: "Máy chủ thử nghiệm đã chạy lại" },
];
/** Channel dùng chung hai workspace giả (175): danh sách gộp phải còn một dòng. */
const FAKE_SHARED_CHANNEL = fakeChannel("C0FAKEAB01", "thong-bao-chung", { isOrgShared: true });

/** Hai workspace giả của một tổ chức cho app chạy `APP_ADAPTERS=fake` (174; channel từ 175, tin ngày 24 và 25/11/2026 từ 176). Token giả, không phải token thật. */
export const FAKE_SLACK_WORKSPACES: readonly FakeSlackWorkspace[] = [
  {
    token: "xoxp-fake-workspace-a-0000000000000000AAAA",
    auth: { url: "https://duan-a.slack.com/", teamId: "T0FAKEA", userId: "U0FAKEA", enterpriseId: "E0FAKE", isEnterpriseInstall: false },
    scopes: READ_SCOPES,
    channels: [fakeChannel("C0FAKEA001", "du-an-a", { roots: fakeRoots("U0FAKEA", "U0FAKEA2") }), fakeChannel("G0FAKEA002", "noi-bo-a", { isPrivate: true }), FAKE_SHARED_CHANNEL],
    users: { U0FAKEA: "Phi", U0FAKEA2: "Lan" },
  },
  {
    token: "xoxp-fake-workspace-b-0000000000000000BBBB",
    auth: { url: "https://duan-b.slack.com/", teamId: "T0FAKEB", userId: "U0FAKEB", enterpriseId: "E0FAKE", isEnterpriseInstall: false },
    scopes: READ_SCOPES,
    channels: [fakeChannel("C0FAKEB001", "du-an-b", { roots: fakeRoots("U0FAKEB", "U0FAKEB2") }), FAKE_SHARED_CHANNEL, fakeChannel("C0FAKEB002", "doi-tac", { isExtShared: true })],
    users: { U0FAKEB: "Phi", U0FAKEB2: "Mai" },
  },
];

/**
 * Slack giả trong bộ nhớ (170): chỉ đọc như port. Ghi lại mọi lời gọi (method, có token không, channel) để test kiểm "chỉ đọc channel
 * đã chọn". Nhận một hay nhiều workspace, mỗi workspace một token (174). Điều khiển: `unreachable`, `failNext` (xếp hàng lỗi cho các lời gọi kế tiếp, kể cả `rate_limited`).
 */
export class FakeSlackGateway implements SlackGateway {
  readonly calls: FakeSlackCall[] = [];
  unreachable: SlackUnreachableReason | null = null;
  /** `token` = chỉ lời gọi mang token đó nhận lỗi; `channelId` = chỉ lời gọi đọc tin của channel đó; vắng cả hai = lời gọi kế tiếp bất kỳ. */
  private readonly queued: { readonly failure: SlackCallFailure; readonly token?: string | undefined; readonly channelId?: string | undefined }[] = [];
  /** Channel đang bị treo đọc (176f) và các lời gọi đang chờ. */
  private readonly heldChannels = new Set<string>();
  private readonly waiting = new Set<() => void>();

  private workspaces: readonly FakeSlackWorkspace[];
  private readonly initial: readonly FakeSlackWorkspace[];

  constructor(...workspaces: readonly FakeSlackWorkspace[]) {
    this.workspaces = workspaces;
    this.initial = workspaces;
  }

  /** Về trạng thái lúc dựng: workspace ban đầu, không lỗi xếp hàng, không `unreachable`, không treo, sổ lời gọi rỗng (harness `/reset`). */
  reset(): void {
    this.release();
    this.workspaces = this.initial;
    this.queued.length = 0;
    this.unreachable = null;
    this.calls.length = 0;
  }

  /** Đổi câu trả lời `auth.test` của workspace giữ `token` (khoá vắng thì giữ nguyên); `false` = không workspace nào giữ token đó. */
  amendAuth(token: string, changes: FakeSlackAuthChanges): boolean {
    if (!this.holds(token)) return false;
    const { scopes, url, enterpriseId, isEnterpriseInstall } = changes;
    this.workspaces = this.workspaces.map((w) => {
      if (w.token !== token) return w;
      const auth = {
        ...w.auth,
        ...(url === undefined ? {} : { url }),
        ...(enterpriseId === undefined ? {} : { enterpriseId }),
        ...(isEnterpriseInstall === undefined ? {} : { isEnterpriseInstall }),
      };
      return { ...w, scopes: scopes === undefined ? w.scopes : scopes, auth };
    });
    return true;
  }

  /** Thay danh sách channel của workspace giữ `token` (175f); mã đã có thì giữ tin mẫu. `false` = không workspace nào giữ token đó. */
  setChannels(token: string, channels: readonly FakeSlackChannelChange[]): boolean {
    if (!this.holds(token)) return false;
    this.workspaces = this.workspaces.map((w) => {
      if (w.token !== token) return w;
      const next = channels.map(({ id, name, isPrivate = false, isOrgShared = false, isExtShared = false }) => ({
        id, name, isPrivate, isOrgShared, isExtShared, roots: w.channels.find((c) => c.id === id)?.roots ?? [],
      }));
      return { ...w, channels: next };
    });
    return true;
  }

  /** Channel theo mã, ở bất kỳ workspace giả nào (176f: gieo memo). */
  channelOf(channelId: string): FakeSlackChannelData | undefined {
    return this.workspaces.flatMap((w) => w.channels).find((c) => c.id === channelId);
  }

  /** Treo `conversations.history` và `conversations.replies` của channel này tới `release` hoặc tới khi `signal` của lời gọi bị huỷ (176f). */
  holdChannel(channelId: string): void {
    this.heldChannels.add(channelId);
  }

  release(): void {
    this.heldChannels.clear();
    for (const resume of [...this.waiting]) resume();
  }

  holds(token: string): boolean {
    return this.workspaces.some((w) => w.token === token);
  }

  /** Thay toàn bộ workspace giả. */
  setWorkspace(...workspaces: readonly FakeSlackWorkspace[]): void {
    this.workspaces = workspaces;
  }

  /** Các lời gọi kế tiếp (mọi method) lần lượt trả các lỗi này. */
  failNext(...failures: SlackCallFailure[]): void {
    this.queued.push(...failures.map((failure) => ({ failure })));
  }

  /** Như `failNext` nhưng chỉ các lời gọi mang `token` này nhận lỗi (175f: danh sách channel hỏi các workspace song song). */
  failNextFor(token: string, ...failures: SlackCallFailure[]): void {
    this.queued.push(...failures.map((failure) => ({ failure, token })));
  }

  /** Như `failNext` nhưng chỉ lời gọi đọc tin của channel này nhận lỗi (176f: danh sách channel và `auth.test` không ăn mất). */
  failNextForChannel(channelId: string, token: string | undefined, ...failures: SlackCallFailure[]): void {
    this.queued.push(...failures.map((failure) => ({ failure, token, channelId })));
  }

  async probe(_opts: SlackCallOptions): Promise<SlackResult<{ readonly reachable: true }>> {
    const pre = this.before({ method: "auth.test", withToken: false });
    return pre ?? { ok: true, value: { reachable: true } };
  }

  async authTest(token: SlackUserToken, _opts: SlackCallOptions): Promise<SlackResult<SlackAuthInfo>> {
    const pre = this.before({ method: "auth.test", withToken: true }, token);
    if (pre) return pre;
    const ws = this.workspaceOf(token);
    return ws ? { ok: true, value: { ...ws.auth, scopes: ws.scopes } } : INVALID_AUTH;
  }

  async listMyChannels(token: SlackUserToken, cursor: string | null, _opts: SlackCallOptions): Promise<SlackResult<SlackPage<SlackChannel>>> {
    const pre = this.before({ method: "users.conversations", withToken: true }, token);
    if (pre) return pre;
    const ws = this.workspaceOf(token);
    if (!ws) return INVALID_AUTH;
    const all = ws.channels.map(({ id, name, isPrivate, isOrgShared, isExtShared }) => ({ id, name, isPrivate, isOrgShared, isExtShared }));
    return { ok: true, value: page(all, cursor, 2) };
  }

  async history(token: SlackUserToken, query: SlackHistoryQuery, opts: SlackCallOptions): Promise<SlackResult<SlackPage<SlackMessage>>> {
    const pre = this.before({ method: "conversations.history", withToken: true, channelId: query.channelId }, token);
    if (pre) return pre;
    const cut = await this.gate(query.channelId, opts.signal);
    if (cut) return cut;
    const ws = this.workspaceOf(token);
    if (!ws) return INVALID_AUTH;
    const channel = ws.channels.find((c) => c.id === query.channelId);
    if (!channel) return { ok: false, failure: { kind: "slack_error", code: "channel_not_found" } };
    const roots = channel.roots
      .filter((r) => within(r.ts, query.oldest, query.latest))
      .sort((a, b) => Number(b.ts) - Number(a.ts))
      .map(rootMessage);
    return { ok: true, value: page(roots, query.cursor, limitOf(ws, query.limit)) };
  }

  async replies(token: SlackUserToken, query: SlackRepliesQuery, opts: SlackCallOptions): Promise<SlackResult<SlackPage<SlackMessage>>> {
    const pre = this.before({ method: "conversations.replies", withToken: true, channelId: query.channelId }, token);
    if (pre) return pre;
    const cut = await this.gate(query.channelId, opts.signal);
    if (cut) return cut;
    const ws = this.workspaceOf(token);
    if (!ws) return INVALID_AUTH;
    const channel = ws.channels.find((c) => c.id === query.channelId);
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
    return { ok: true, value: page(items, query.cursor, limitOf(ws, query.limit)) };
  }

  async userInfo(token: SlackUserToken, userId: string, _opts: SlackCallOptions): Promise<SlackResult<SlackUser>> {
    const pre = this.before({ method: "users.info", withToken: true }, token);
    if (pre) return pre;
    const ws = this.workspaceOf(token);
    if (!ws) return INVALID_AUTH;
    const users = ws.users ?? {};
    if (!Object.prototype.hasOwnProperty.call(users, userId)) return { ok: false, failure: { kind: "slack_error", code: "user_not_found" } };
    return { ok: true, value: { id: userId, name: users[userId] ?? null } };
  }

  private before(call: FakeSlackCall, token?: SlackUserToken): { ok: false; failure: SlackCallFailure } | null {
    this.calls.push(call);
    if (this.unreachable) return { ok: false, failure: { kind: "unreachable", reason: this.unreachable } };
    const reads = call.method === "conversations.history" || call.method === "conversations.replies";
    const at = this.queued.findIndex((q) => (q.token === undefined || q.token === token) && (q.channelId === undefined || (reads && q.channelId === call.channelId)));
    if (at < 0) return null;
    const [next] = this.queued.splice(at, 1);
    return { ok: false, failure: next!.failure };
  }

  /** `null` = đọc tiếp; bị huỷ lúc đang treo thì trả lỗi như lời gọi thật bị cắt. */
  private async gate(channelId: string, signal: AbortSignal | undefined): Promise<{ ok: false; failure: SlackCallFailure } | null> {
    if (this.heldChannels.has(channelId) && !signal?.aborted) {
      await new Promise<void>((resolve) => {
        const resume = (): void => {
          this.waiting.delete(resume);
          signal?.removeEventListener("abort", resume);
          resolve();
        };
        this.waiting.add(resume);
        signal?.addEventListener("abort", resume, { once: true });
      });
    }
    return signal?.aborted ? { ok: false, failure: { kind: "unreachable", reason: "timeout" } } : null;
  }

  private workspaceOf(token: SlackUserToken): FakeSlackWorkspace | undefined {
    return this.workspaces.find((w) => w.token === token);
  }
}

function limitOf(ws: FakeSlackWorkspace, requested: number): number {
  return Math.max(1, Math.min(requested, ws.maxPerCall ?? 1000));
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
