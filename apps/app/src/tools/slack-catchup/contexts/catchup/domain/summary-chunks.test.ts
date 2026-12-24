import { describe, expect, it } from "vitest";
import type { ChannelTranscript, TranscriptItem, TranscriptMessage } from "./channel-transcript.ts";
import { MESSAGE_OVERHEAD_CHARS, MIN_CHUNK_CHARS, messageCharsOf, planSummaryChunks, retryChunkOf, type SummaryChunk } from "./summary-chunks.ts";

let n = 0;
const m = (chars: number): TranscriptMessage => {
  n++;
  return { code: `m${n}`, ts: `${1_800_000_000 + n}.000100`, userId: "U01", text: "x".repeat(chars), beforePeriod: false };
};
const single = (chars: number): TranscriptItem => ({ kind: "message", message: m(chars) });
const thread = (rootChars: number, ...replyChars: number[]): TranscriptItem => ({ kind: "thread", root: m(rootChars), replies: replyChars.map(m) });
const transcriptOf = (...items: TranscriptItem[]): ChannelTranscript => ({ items, messages: 0, threads: 0, truncated: 0, withoutText: 0 });
const sizeOf = (c: SummaryChunk): number => c.messages.reduce((s, x) => s + messageCharsOf(x), 0);
const BUDGET = MIN_CHUNK_CHARS;
const body = (k: number): number => k - MESSAGE_OVERHEAD_CHARS;

describe("chia phần (171 AC-2)", () => {
  it("gom tin và thread theo thứ tự tới khi đầy ngân sách; không phần nào vượt ngân sách", () => {
    n = 0;
    const t = transcriptOf(single(body(3000)), thread(body(2000), body(2000)), single(body(3000)), single(body(3000)));
    const chunks = planSummaryChunks(t, BUDGET);
    expect(chunks.map((c) => c.messages.map((x) => x.code))).toEqual([["m1", "m2", "m3"], ["m4", "m5"]]);
    expect(chunks.map((c) => c.threadCodes)).toEqual([["m2"], []]);
    expect(chunks.every((c) => sizeOf(c) <= BUDGET)).toBe(true);
    expect(chunks[0]?.messages.map((x) => x.threadCode)).toEqual([null, "m2", "m2"]);
  });

  it("thread không vừa phần đang gom thì sang phần mới, nằm trọn một phần", () => {
    n = 0;
    const chunks = planSummaryChunks(transcriptOf(single(body(5000)), thread(body(2000), body(2000), body(2000))), BUDGET);
    expect(chunks.map((c) => c.messages.map((x) => x.code))).toEqual([["m1"], ["m2", "m3", "m4"]]);
  });

  it("thread dài hơn một phần: chia nhiều phần liên tiếp, phần sau mở bằng tin gốc lặp lại; mỗi trả lời ở đúng một phần", () => {
    n = 0;
    const replies = Array.from({ length: 5 }, () => body(3000));
    const chunks = planSummaryChunks(transcriptOf(thread(body(1000), ...replies), single(100)), BUDGET);
    expect(chunks.map((c) => c.messages.map((x) => `${x.code}${x.repeated ? "*" : ""}`))).toEqual([
      ["m1", "m2", "m3"],
      ["m1*", "m4", "m5"],
      ["m1*", "m6", "m7"],
    ]);
    expect(chunks.map((c) => c.threadCodes)).toEqual([["m1"], ["m1"], ["m1"]]);
    expect(chunks.every((c) => sizeOf(c) <= BUDGET)).toBe(true);
  });

  it("bản ghi rỗng → không có phần; ngân sách nhỏ hơn MIN_CHUNK_CHARS là lỗi lập trình", () => {
    expect(planSummaryChunks(transcriptOf())).toEqual([]);
    expect(() => planSummaryChunks(transcriptOf(), MIN_CHUNK_CHARS - 1)).toThrow(RangeError);
  });

  it("phần hỏi lại chỉ gồm tin của các thread còn thiếu", () => {
    n = 0;
    const [chunk] = planSummaryChunks(transcriptOf(single(10), thread(10, 10), thread(10, 10, 10)), BUDGET);
    if (chunk === undefined) throw new Error("thiếu phần");
    const retry = retryChunkOf(chunk, ["m4"]);
    expect(retry.messages.map((x) => x.code)).toEqual(["m4", "m5", "m6"]);
    expect(retry.threadCodes).toEqual(["m4"]);
  });
});
