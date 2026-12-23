import type { VnDateWindow } from "./vn-date-window.ts";

/**
 * Số đo một channel (145 AC-10), thuần: phân loại tin gốc đọc từ history trong cửa sổ đọc và đếm trả lời trong khoảng ngày.
 * Tin gốc = tin không thuộc thread hoặc chính tin mở thread (`threadTs` vắng hoặc bằng `ts`).
 */
export interface MeasurableMessage {
  readonly ts: string;
  readonly threadTs: string | null;
  readonly replyCount: number;
  readonly latestReply: string | null;
}

export interface HistoryClassification {
  /** Tin gốc có `ts` trong khoảng ngày. */
  readonly messagesInRange: number;
  /** `ts` của tin gốc trong khoảng ngày có trả lời. */
  readonly threadsInRange: readonly string[];
  /** `ts` của tin gốc trước khoảng ngày mà trả lời mới nhất nằm từ đầu khoảng ngày trở đi, kể cả sau ngày `to` (thread cũ có trả lời mới). */
  readonly oldThreads: readonly string[];
  /** Số ngày phải đọc lùi để bắt hết `oldThreads` (làm tròn lên), 0 nếu không có. */
  readonly lookbackNeededDays: number;
  /** Tin gốc có trả lời mà thiếu `latestReply` (không biết có trả lời mới không). */
  readonly latestReplyMissing: number;
}

const seconds = (ts: string): number => Number(ts);
const isRoot = (m: MeasurableMessage): boolean => m.threadTs === null || m.threadTs === m.ts;

export function classifyHistory(messages: readonly MeasurableMessage[], window: VnDateWindow): HistoryClassification {
  let messagesInRange = 0;
  let latestReplyMissing = 0;
  let lookbackNeededDays = 0;
  const threadsInRange: string[] = [];
  const oldThreads: string[] = [];
  for (const m of messages) {
    if (!isRoot(m)) continue;
    const t = seconds(m.ts);
    const inRange = t >= window.rangeStart && t < window.rangeEnd;
    if (inRange) messagesInRange++;
    if (m.replyCount <= 0) continue;
    if (m.latestReply === null) latestReplyMissing++;
    if (inRange) threadsInRange.push(m.ts);
    else if (t < window.rangeStart && m.latestReply !== null && seconds(m.latestReply) >= window.rangeStart) {
      oldThreads.push(m.ts);
      lookbackNeededDays = Math.max(lookbackNeededDays, Math.ceil((window.rangeStart - t) / 86_400));
    }
  }
  return { messagesInRange, threadsInRange, oldThreads, lookbackNeededDays, latestReplyMissing };
}

/** Số trả lời (không tính tin mở thread) có `ts` trong khoảng ngày. */
export function countRepliesInRange(replies: readonly MeasurableMessage[], threadTs: string, window: VnDateWindow): number {
  return replies.filter((r) => r.ts !== threadTs && seconds(r.ts) >= window.rangeStart && seconds(r.ts) < window.rangeEnd).length;
}
