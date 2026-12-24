import type { SlackCallOptions, SlackGateway, SlackMessage, SlackPage, SlackResult, SlackUserToken } from "../../../shared/ports/slack-gateway.port.ts";
import type { ReadResult, SlackCallBudget } from "./slack-retry.ts";

/**
 * Đọc tin của một channel đã chọn (170; dùng lại ở 176): trọn history của một cửa sổ và trả lời của một thread, theo trang, qua
 * `SlackCallBudget` (chờ khi bị giới hạn, trần thời gian). Không lọc hay giữ gì khác ngoài tin đã đọc và số đếm. Người gọi chịu trách
 * nhiệm chỉ đưa channel đã qua `selectChannels`.
 */
export const DEFAULT_PAGE_LIMIT = 1000;
export const MAX_PAGES_PER_READ = 500;
export const SLACK_CALL_TIMEOUT_MS = 30_000;

export interface ChannelRead {
  readonly messages: readonly SlackMessage[];
  /** Số lời gọi Slack (kể cả lần gọi lại vì giới hạn). */
  readonly calls: number;
  /** Số tin nhiều nhất của một trang còn trang sau (đo số tin tối đa mỗi lần gọi); 0 nếu chỉ một trang. */
  readonly maxPerCall: number;
}

export type ChannelReadResult = ReadResult<ChannelRead> & { readonly calls: number };

export class SlackChannelReader {
  constructor(
    private readonly gateway: Pick<SlackGateway, "history" | "replies">,
    private readonly budget: SlackCallBudget,
    private readonly pageLimit: number = DEFAULT_PAGE_LIMIT,
  ) {}

  /** History của channel trong (oldest, latest), mọi trang. */
  history(token: SlackUserToken, channelId: string, oldest: string, latest: string): Promise<ChannelReadResult> {
    return this.readAll((cursor, opts) => this.gateway.history(token, { channelId, oldest, latest, cursor, limit: this.pageLimit }, opts));
  }

  /** Tin của một thread trong (oldest, latest), mọi trang (Slack trả kèm tin mở thread). */
  replies(token: SlackUserToken, channelId: string, threadTs: string, oldest: string, latest: string): Promise<ChannelReadResult> {
    return this.readAll((cursor, opts) => this.gateway.replies(token, { channelId, threadTs, oldest, latest, cursor, limit: this.pageLimit }, opts));
  }

  private async readAll(fetchPage: (cursor: string | null, opts: SlackCallOptions) => Promise<SlackResult<SlackPage<SlackMessage>>>): Promise<ChannelReadResult> {
    const messages: SlackMessage[] = [];
    const startCalls = this.budget.stats.calls;
    const calls = (): number => this.budget.stats.calls - startCalls;
    let cursor: string | null = null;
    let maxPerCall = 0;
    for (let pageNo = 0; ; pageNo++) {
      if (pageNo >= MAX_PAGES_PER_READ) return { kind: "stopped", reason: "page_cap", calls: calls() };
      const timeoutMs = Math.max(1, Math.min(SLACK_CALL_TIMEOUT_MS, this.budget.remainingMs()));
      const r = await this.budget.call(() => fetchPage(cursor, { timeoutMs, signal: this.budget.signal }));
      if (r.kind !== "ok") return { ...r, calls: calls() };
      messages.push(...r.value.items);
      if (!r.value.hasMore || r.value.nextCursor === null) break;
      maxPerCall = Math.max(maxPerCall, r.value.items.length);
      cursor = r.value.nextCursor;
    }
    return { kind: "ok", value: { messages, calls: calls(), maxPerCall }, calls: calls() };
  }
}
