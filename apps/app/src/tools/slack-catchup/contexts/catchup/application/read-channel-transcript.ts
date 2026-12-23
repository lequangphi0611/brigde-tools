import type { SlackMessage, SlackUserToken } from "../../../shared/ports/slack-gateway.port.ts";
import { classifyHistory } from "../domain/channel-measure.ts";
import { buildChannelTranscript, type ChannelTranscript } from "../domain/channel-transcript.ts";
import type { VnDateWindow } from "../domain/vn-date-window.ts";
import type { SlackChannelReader } from "./slack-channel-reader.ts";
import type { ReadResult } from "./slack-retry.ts";

/**
 * Đọc một channel đã chọn thành bản ghi (147; 151 dùng lại): history của cửa sổ đọc (đọc lùi), rồi trả lời của các thread trong khoảng
 * ngày và thread cũ có trả lời mới (`classifyHistory`), tối đa `maxThreads` thread, rồi `buildChannelTranscript`. Người gọi chỉ đưa
 * channel đã qua `selectChannels`. Không lưu, không log.
 */
export const DEFAULT_MAX_THREADS = 200;

export interface ChannelTranscriptRead {
  readonly transcript: ChannelTranscript;
  /** Thread đã đọc trả lời. */
  readonly threadsRead: number;
  /** Thread có trả lời mà không đọc vì vượt `maxThreads` (trả lời của chúng không có trong bản ghi). */
  readonly threadsSkipped: number;
  readonly oldThreads: number;
  /** Bằng số ngày đọc lùi thì có thể còn thread cũ hơn không bắt được. */
  readonly lookbackNeededDays: number;
  readonly latestReplyMissing: number;
  readonly historyCalls: number;
  readonly repliesCalls: number;
}

export type ChannelTranscriptReadResult = ReadResult<ChannelTranscriptRead> & { readonly calls: number };

const slackTs = (seconds: number): string => `${seconds}.000000`;

export async function readChannelTranscript(
  reader: SlackChannelReader,
  token: SlackUserToken,
  channelId: string,
  window: VnDateWindow,
  maxThreads: number = DEFAULT_MAX_THREADS,
): Promise<ChannelTranscriptReadResult> {
  const history = await reader.history(token, channelId, slackTs(window.readStart), slackTs(window.rangeEnd));
  if (history.kind !== "ok") return history;
  const c = classifyHistory(history.value.messages, window);
  const active = [...c.threadsInRange, ...c.oldThreads];
  const toRead = active.slice(0, maxThreads);
  const replies = new Map<string, readonly SlackMessage[]>();
  let repliesCalls = 0;
  for (const threadTs of toRead) {
    const r = await reader.replies(token, channelId, threadTs, slackTs(window.rangeStart), slackTs(window.rangeEnd));
    repliesCalls += r.calls;
    if (r.kind !== "ok") return { ...r, calls: history.calls + repliesCalls };
    replies.set(threadTs, r.value.messages);
  }
  const transcript = buildChannelTranscript({ history: history.value.messages, replies, window });
  const calls = history.calls + repliesCalls;
  return {
    kind: "ok",
    calls,
    value: {
      transcript,
      threadsRead: toRead.length,
      threadsSkipped: active.length - toRead.length,
      oldThreads: c.oldThreads.length,
      lookbackNeededDays: c.lookbackNeededDays,
      latestReplyMissing: c.latestReplyMissing,
      historyCalls: history.calls,
      repliesCalls,
    },
  };
}
