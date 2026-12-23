import { describe, expect, it } from "vitest";
import { classifyHistory, countRepliesInRange, type MeasurableMessage } from "./channel-measure.ts";
import type { VnDateWindow } from "./vn-date-window.ts";

const DAY = 86_400;
const start = 1_800_000_000;
const window: VnDateWindow = { rangeStart: start, rangeEnd: start + 7 * DAY, readStart: start - 30 * DAY, lookbackDays: 30 };
const ts = (s: number): string => `${s}.000100`;
const msg = (t: number, extra: Partial<MeasurableMessage> = {}): MeasurableMessage => ({ ts: ts(t), threadTs: null, replyCount: 0, latestReply: null, ...extra });

describe("số đo một channel (145 AC-10)", () => {
  it("đếm tin gốc trong khoảng, thread trong khoảng, thread cũ có trả lời mới", () => {
    const messages: MeasurableMessage[] = [
      msg(start + 10),
      msg(start + DAY, { threadTs: ts(start + DAY), replyCount: 3, latestReply: ts(start + 2 * DAY) }),
      msg(start - 3 * DAY + 5, { threadTs: ts(start - 3 * DAY + 5), replyCount: 2, latestReply: ts(start + 100) }),
      msg(start - 10 * DAY, { replyCount: 4, latestReply: ts(start - 9 * DAY) }),
      msg(start - DAY),
      msg(start + 7 * DAY),
      msg(start + 3 * DAY, { threadTs: ts(start + DAY) }),
    ];
    const r = classifyHistory(messages, window);
    expect(r.messagesInRange).toBe(2);
    expect(r.threadsInRange).toEqual([ts(start + DAY)]);
    expect(r.oldThreads).toEqual([ts(start - 3 * DAY + 5)]);
    expect(r.lookbackNeededDays).toBe(3);
    expect(r.latestReplyMissing).toBe(0);
  });

  it("thread cũ có trả lời mới nhất sau ngày to vẫn tính (có thể còn trả lời trong khoảng)", () => {
    const r = classifyHistory([msg(start - DAY, { replyCount: 3, latestReply: ts(start + 9 * DAY) })], window);
    expect(r.oldThreads).toEqual([ts(start - DAY)]);
  });

  it("thiếu latest_reply được đếm riêng, không coi là thread cũ có trả lời mới", () => {
    const r = classifyHistory([msg(start - DAY, { replyCount: 1 }), msg(start + 5, { replyCount: 2 })], window);
    expect(r.latestReplyMissing).toBe(2);
    expect(r.oldThreads).toEqual([]);
    expect(r.threadsInRange).toEqual([ts(start + 5)]);
  });

  it("đếm trả lời trong khoảng, bỏ tin mở thread", () => {
    const root = ts(start - DAY);
    const replies = [msg(start - DAY, { threadTs: root }), msg(start - 100, { threadTs: root }), msg(start + 1, { threadTs: root }), msg(start + 7 * DAY, { threadTs: root })];
    expect(countRepliesInRange(replies, root, window)).toBe(1);
  });
});
