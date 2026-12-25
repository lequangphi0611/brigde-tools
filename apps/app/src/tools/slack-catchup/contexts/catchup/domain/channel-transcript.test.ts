import { describe, expect, it } from "vitest";
import { buildChannelTranscript, MAX_MESSAGE_CHARS, transcriptMessages, type TranscriptSource } from "./channel-transcript.ts";
import type { VnDateWindow } from "./vn-date-window.ts";

const DAY = 86_400;
const start = 1_800_000_000;
const window: VnDateWindow = { rangeStart: start, rangeEnd: start + 7 * DAY, readStart: start - 30 * DAY, lookbackDays: 30 };
const ts = (s: number): string => `${s}.000100`;
const msg = (t: number, text: string, extra: Partial<TranscriptSource> = {}): TranscriptSource => ({ ts: ts(t), threadTs: null, replyCount: 0, userId: "U01", subtype: null, text, ...extra });
const reply = (root: number, t: number, text: string): TranscriptSource => msg(t, text, { threadTs: ts(root) });

describe("bản ghi channel (171 AC-1)", () => {
  it("mã tin m1.. theo thời gian trên cả channel; thread = tin gốc + trả lời trong khoảng; tin lẻ giữ nguyên", () => {
    const history = [msg(start + 500, "lẻ sau"), msg(start + 100, "gốc", { threadTs: ts(start + 100), replyCount: 2 }), msg(start + 10, "lẻ đầu")];
    const replies = new Map([[ts(start + 100), [msg(start + 100, "gốc", { threadTs: ts(start + 100), replyCount: 2 }), reply(start + 100, start + 600, "trả lời 2"), reply(start + 100, start + 200, "trả lời 1")]]]);
    const t = buildChannelTranscript({ history, replies, window });
    expect(t.items.map((i) => i.kind)).toEqual(["message", "thread", "message"]);
    expect(transcriptMessages(t).map((m) => [m.code, m.text])).toEqual([
      ["m1", "lẻ đầu"],
      ["m2", "gốc"],
      ["m3", "trả lời 1"],
      ["m5", "trả lời 2"],
      ["m4", "lẻ sau"],
    ]);
    expect(t.messages).toBe(5);
    expect(t.threads).toBe(1);
    expect(t.truncated).toBe(0);
  });

  it("thread cũ: tin gốc trước khoảng đi kèm làm bối cảnh (beforePeriod); trả lời ngoài khoảng bị bỏ", () => {
    const oldRoot = msg(start - 3 * DAY, "gốc cũ", { threadTs: ts(start - 3 * DAY), replyCount: 3 });
    const replies = new Map([[oldRoot.ts, [reply(start - 3 * DAY, start - DAY, "trước kỳ"), reply(start - 3 * DAY, start + 50, "trong kỳ"), reply(start - 3 * DAY, start + 8 * DAY, "sau kỳ")]]]);
    const t = buildChannelTranscript({ history: [oldRoot, msg(start - 2 * DAY, "lẻ trước kỳ")], replies, window });
    expect(t.items).toHaveLength(1);
    const item = t.items[0];
    expect(item?.kind === "thread" && [item.root.beforePeriod, item.replies.map((r) => [r.text, r.beforePeriod])]).toEqual([true, [["trong kỳ", false]]]);
  });

  it("tin gốc trước khoảng không có trả lời trong khoảng bị bỏ; tin gốc trong khoảng mà mọi trả lời ngoài khoảng là tin lẻ", () => {
    const old = msg(start - DAY, "cũ", { threadTs: ts(start - DAY), replyCount: 1 });
    const root = msg(start + 5, "gốc", { threadTs: ts(start + 5), replyCount: 1 });
    const replies = new Map([
      [old.ts, [reply(start - DAY, start - 100, "cũ hơn")]],
      [root.ts, [reply(start + 5, start + 8 * DAY, "sau kỳ")]],
    ]);
    const t = buildChannelTranscript({ history: [old, root], replies, window });
    expect(t.items.map((i) => i.kind)).toEqual(["message"]);
    expect(t.threads).toBe(0);
  });

  it("bỏ tin rỗng, tin vào/ra channel, trả lời trùng; tin gốc rỗng của thread vẫn giữ làm khung", () => {
    const root = msg(start + 1, "  ", { threadTs: ts(start + 1), replyCount: 2 });
    const r = reply(start + 1, start + 2, "có chữ");
    const history = [root, msg(start + 3, "vào", { subtype: "channel_join" }), msg(start + 4, "ra", { subtype: "channel_leave" }), msg(start + 5, "")];
    const t = buildChannelTranscript({ history, replies: new Map([[root.ts, [r, r, reply(start + 1, start + 6, "")]]]), window });
    expect(transcriptMessages(t).map((m) => m.text)).toEqual(["  ", "có chữ"]);
  });

  it("tin dài hơn MAX_MESSAGE_CHARS bị cắt (kể cả dấu …) và được đếm", () => {
    const long = "á".repeat(MAX_MESSAGE_CHARS + 5);
    const t = buildChannelTranscript({ history: [msg(start + 1, long)], replies: new Map(), window });
    const m = transcriptMessages(t)[0];
    expect([...(m?.text ?? "")].length).toBe(MAX_MESSAGE_CHARS);
    expect(m?.text.endsWith("…")).toBe(true);
    expect(t.truncated).toBe(1);
  });

  it("bản ghi rỗng khi không có tin trong khoảng", () => {
    expect(buildChannelTranscript({ history: [], replies: new Map(), window })).toEqual({ items: [], messages: 0, threads: 0, truncated: 0, withoutText: 0 });
  });
});

describe("tin không có chữ (177 AC-22)", () => {
  it("đếm tin gốc và trả lời đã đọc trong khoảng ngày; không đếm tin hệ thống, tin ngoài khoảng hay tin trùng", () => {
    const root = msg(start + 1, " ", { threadTs: ts(start + 1), replyCount: 2 });
    const oldRoot = msg(start - DAY, "", { threadTs: ts(start - DAY), replyCount: 2 });
    const silent = reply(start + 1, start + 3, "");
    const broadcast = msg(start + 3, "", { threadTs: ts(start + 1), subtype: "thread_broadcast" });
    const history = [root, oldRoot, broadcast, msg(start + 4, "", { subtype: "bot_message" }), msg(start + 4, ""), msg(start + 5, "vào", { subtype: "channel_join" }), msg(start + 6, "", { subtype: "channel_leave" }), msg(start + 8 * DAY, ""), msg(start - 2 * DAY, "")];
    const replies = new Map([
      [root.ts, [root, reply(start + 1, start + 2, "có chữ"), silent, silent, reply(start + 1, start + 9 * DAY, "")]],
      [oldRoot.ts, [reply(start - DAY, start - 100, ""), reply(start - DAY, start + 7, "")]],
    ]);
    const t = buildChannelTranscript({ history, replies, window });
    // Tin gốc trống, một trả lời trống (broadcast là chính nó), một thẻ bot, một trả lời trống của thread cũ.
    expect(t.withoutText).toBe(4);
    expect(transcriptMessages(t).map((m) => m.text)).toEqual([" ", "có chữ"]);
  });

  it("channel không có tin nào có chữ vẫn có số đếm", () => {
    const t = buildChannelTranscript({ history: [msg(start + 1, ""), msg(start + 2, "")], replies: new Map(), window });
    expect([t.messages, t.withoutText]).toEqual([0, 2]);
  });
});
