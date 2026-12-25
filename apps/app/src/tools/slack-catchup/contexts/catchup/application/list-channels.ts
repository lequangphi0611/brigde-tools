import type { SlackChannel, SlackGateway, SlackPage, SlackUserToken } from "../../../shared/ports/slack-gateway.port.ts";
import { SLACK_CALL_TIMEOUT_MS } from "./slack-channel-reader.ts";
import type { ReadResult, SlackCallBudget } from "./slack-retry.ts";

export const MAX_CHANNEL_LIST_PAGES = 50;

/** `users.conversations` mọi trang của một token (170, 172, 175), qua `SlackCallBudget`. Thiếu một trang thì không trả danh sách dở. */
export async function listChannels(
  gateway: Pick<SlackGateway, "listMyChannels">,
  token: SlackUserToken,
  budget: SlackCallBudget,
): Promise<ReadResult<{ readonly channels: readonly SlackChannel[]; readonly calls: number }>> {
  const channels: SlackChannel[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_CHANNEL_LIST_PAGES; page++) {
    const at: string | null = cursor;
    const timeoutMs = Math.max(1, Math.min(SLACK_CALL_TIMEOUT_MS, budget.remainingMs()));
    const r: ReadResult<SlackPage<SlackChannel>> = await budget.call(() => gateway.listMyChannels(token, at, { timeoutMs, signal: budget.signal }));
    if (r.kind !== "ok") return r;
    channels.push(...r.value.items);
    if (!r.value.hasMore || r.value.nextCursor === null) return { kind: "ok", value: { channels, calls: page + 1 } };
    cursor = r.value.nextCursor;
  }
  return { kind: "stopped", reason: "page_cap" };
}
