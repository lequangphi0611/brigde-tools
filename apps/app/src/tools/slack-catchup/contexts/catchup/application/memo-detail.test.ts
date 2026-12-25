import { describe, expect, it } from "vitest";
import { NOTE_GROUPS } from "../domain/channel-notes.ts";
import { memoDetailOf } from "./memo-detail.ts";
import type { MemoChannel, MemoChannelNotes, MemoContent, StoredMemoResult } from "./memo-repository.port.ts";
import type { ChannelPoint, ChannelSummary } from "./summarize-channel.ts";

const channel = (n: number): MemoChannel => ({ label: `ch${n}`, workspaceId: n, workspaceName: `W${n}`, workspaceHost: `w${n}.slack.com`, channelId: `C0TEST00${n}`, name: `kenh-${n}`, isPrivate: true });
const record = { channels: [channel(1), channel(2)] };
const point = (code: string, over: Partial<ChannelPoint> = {}): ChannelPoint => ({ code, group: "fyi", text: `ý ${code}`, messageCodes: ["m1"], ...over });
const summary = (points: readonly ChannelPoint[], over: Partial<ChannelSummary> = {}): ChannelSummary => ({
  status: "done",
  stopReason: null,
  points,
  verdicts: [],
  coverage: { messages: 9, threads: 2, truncated: 1, chunks: 3, chunksFailed: 1, chunksNotRun: 0, aiCalls: 4, retries: 1, threadsUnjudged: ["m2"], threadsWithoutPoints: ["m1"], messagesUnsummarized: 5, messagesUncited: 4, invalidCodes: 6, droppedPoints: 7, unknownThreads: 8 },
  model: "m",
  ...over,
});
const counts = { messagesWithoutText: 2, messages: 9, threadsRead: 2, threadsSkipped: 1, oldThreads: 1, lookbackDays: 30, lookbackNeededDays: 4 };
const notes = (points: readonly ChannelPoint[]): MemoChannelNotes => ({
  read: "ok",
  counts,
  summary: summary(points),
  messages: [{ code: "m1", ts: "1795485600.000100", threadTs: null }, { code: "m2", ts: "1795486320.000200", threadTs: "1795485600.000100" }],
});
const unread: MemoChannelNotes = { read: "slack_error", counts: null, summary: null, messages: [] };
const content = (over: Partial<MemoContent> = {}): MemoContent => ({ status: "done", reason: null, items: [], duplicates: 0, invalidCodes: 0, droppedItems: 0, model: "m", droppedPoints: [], waitingMoved: [], mentions: [], ...over });
const detail = (stored: StoredMemoResult) => memoDetailOf(record, stored)!;

const ROOT = { at: "2026-11-24T02:00:00.000Z", link: "https://w1.slack.com/archives/C0TEST001/p1795485600000100", inThread: false };
const REPLY = { at: "2026-11-24T02:12:00.000Z", link: "https://w1.slack.com/archives/C0TEST001/p1795486320000200?thread_ts=1795485600.000100&cid=C0TEST001", inThread: true };

describe("177 AC-3 nội dung memo để đọc", () => {
  it("mục xếp theo nhóm, việc đang chờ tôi trước, trong nhóm giữ thứ tự AI", () => {
    const item = (group: (typeof NOTE_GROUPS)[number], text: string) => ({ group, text, pointCodes: ["ch1-p1"] });
    const { items } = detail({ content: content({ items: [item("fyi", "a"), item("waiting_on_me", "b"), item("decided", "c"), item("waiting_on_me", "d")] }), channels: [notes([point("p1")]), null] });
    expect(items.map((i) => [i.group, i.text])).toEqual([["waiting_on_me", "b"], ["waiting_on_me", "d"], ["decided", "c"], ["fyi", "a"]]);
  });

  it("mỗi ý có mã, channel, giờ và link tin gốc của đúng workspace; mã tin không lưu chỗ thì bỏ", () => {
    const { points } = detail({ content: content(), channels: [notes([point("p1", { messageCodes: ["m1", "m2", "m9"] })]), notes([point("p1")])] });
    expect(points).toEqual([
      { code: "ch1-p1", channel: "ch1", group: "fyi", text: "ý p1", sources: [ROOT, REPLY] },
      { code: "ch2-p1", channel: "ch2", group: "fyi", text: "ý p1", sources: [{ ...ROOT, link: "https://w2.slack.com/archives/C0TEST002/p1795485600000100" }] },
    ]);
  });

  it("ý trùng hẳn chỉ còn một, như lúc gộp: mỗi ý hoặc được dẫn hoặc ở danh sách bị rơi", () => {
    const { points } = detail({ content: content({ duplicates: 1 }), channels: [notes([point("p1"), point("p2", { text: "Ý  P1" })]), null] });
    expect(points.map((p) => p.code)).toEqual(["ch1-p1"]);
  });

  it("link chỉ dựng từ địa chỉ đã lưu: link trong chữ của AI vẫn là chữ; host hay ts lạ thì không có link", () => {
    const text = "xem https://evil.example/x";
    const odd: MemoChannelNotes = { ...notes([point("p1", { text })]), messages: [{ code: "m1", ts: "javascript:1", threadTs: null }] };
    expect(detail({ content: content(), channels: [odd, null] }).points).toEqual([{ code: "ch1-p1", channel: "ch1", group: "fyi", text, sources: [{ at: null, link: null, inThread: false }] }]);
    const strange = memoDetailOf({ channels: [{ ...channel(1), workspaceHost: "evil.example" }] }, { content: content(), channels: [notes([point("p1")])] });
    expect(strange?.points[0]?.sources).toEqual([{ ...ROOT, link: null }]);
  });

  it("ý bị rơi, việc chờ tôi bị gộp sang nhóm khác, tin nhắc tên kèm nguồn", () => {
    const mentions = [{ channel: "ch1", code: "m2", kind: "tag" as const, covered: false }, { channel: "ch2", code: "m1", kind: "name" as const, covered: true }];
    expect(detail({ content: content({ droppedPoints: ["ch1-p2"], waitingMoved: ["ch1-p1"], mentions }), channels: [notes([point("p1"), point("p2")]), unread] })).toMatchObject({
      droppedPoints: ["ch1-p2"],
      waitingMoved: ["ch1-p1"],
      mentions: [{ channel: "ch1", kind: "tag", covered: false, source: REPLY }, { channel: "ch2", kind: "name", covered: true, source: null }],
    });
  });

  it("độ phủ: phần đã đọc, phần AI bỏ sót, thread chưa phán quyết và thread không có ý nào kèm link (AC-7); channel không đọc được thì null", () => {
    expect(detail({ content: content({ droppedItems: 2 }), channels: [notes([]), unread] })).toMatchObject({
      merge: { status: "done", reason: null, model: "m", discardedItems: 2 },
      coverage: [
        { channel: "ch1", counts, summary: { status: "done", stopReason: null, chunks: 3, chunksFailed: 1, chunksNotRun: 0, threads: 2, truncated: 1, messagesUnsummarized: 5, messagesUncited: 4, discardedPoints: 7, threadsUnjudged: [REPLY], threadsWithoutPoints: [ROOT] } },
        { channel: "ch2", counts: null, summary: null },
      ],
    });
  });

  it("số thread AI đã tóm đi theo độ phủ; memo lưu thiếu số này là null", () => {
    const { threads: _, ...coverage } = summary([]).coverage;
    const old = { ...notes([]), summary: summary([], { coverage: coverage as ChannelSummary["coverage"] }) };
    expect(detail({ content: content(), channels: [notes([]), old] }).coverage.map((c) => c.summary?.threads)).toEqual([2, null]);
  });

  it("177 AC-22 số tin không có chữ; memo lưu trước khi có số này là null, không phải 0", () => {
    const { messagesWithoutText: _, ...old } = counts;
    const { coverage } = detail({ content: content(), channels: [notes([]), { ...notes([]), counts: old }] });
    expect(coverage.map((c) => c.counts?.messagesWithoutText)).toEqual([2, null]);
  });

  it("không có kết quả → null; không đọc được channel nào thì vẫn có độ phủ, chưa có bước gộp", () => {
    expect(memoDetailOf(record, { content: null, channels: [null, null] })).toBeNull();
    expect(detail({ content: null, channels: [unread, unread] })).toMatchObject({ merge: null, items: [], points: [], droppedPoints: [], mentions: [], coverage: [{ channel: "ch1" }, { channel: "ch2" }] });
  });
});
