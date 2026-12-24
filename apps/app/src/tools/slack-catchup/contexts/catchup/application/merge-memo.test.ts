import { describe, expect, it } from "vitest";
import { ScriptedCatchupAi } from "../../../test-harness/scripted-catchup-ai.ts";
import { buildChannelTranscript, type TranscriptSource } from "../domain/channel-transcript.ts";
import { MAX_MERGE_CONTENT_CHARS, MEMO_SCHEMA, MERGE_SYSTEM_PROMPT } from "../domain/memo-merge.ts";
import type { CatchupReader } from "../domain/summary-prompt.ts";
import type { VnDateWindow } from "../domain/vn-date-window.ts";
import { CATCHUP_AI_STOP_REASONS } from "./catchup-ai.port.ts";
import { MergeMemo, type MemoChannelInput } from "./merge-memo.ts";
import type { ChannelPoint, ChannelSummary } from "./summarize-channel.ts";

const start = 1_800_000_000;
const window: VnDateWindow = { rangeStart: start, rangeEnd: start + 7 * 86_400, readStart: start - 30 * 86_400, lookbackDays: 30 };
const reader: CatchupReader = { slackUserId: "U0READER", name: "Phi", callNames: [] };
const msg = (t: number, text: string, userId = "U0A"): TranscriptSource => ({ ts: `${start + t}.000100`, threadTs: null, replyCount: 0, userId, subtype: null, text });

function summary(points: ChannelPoint[], status: ChannelSummary["status"] = "done"): ChannelSummary {
  return {
    status,
    stopReason: null,
    points,
    verdicts: [],
    model: "m",
    coverage: { messages: 0, threads: 0, truncated: 0, chunks: 1, chunksFailed: 0, chunksNotRun: 0, aiCalls: 1, retries: 0, threadsUnjudged: [], threadsWithoutPoints: [], messagesUnsummarized: 0, messagesUncited: 0, invalidCodes: 0, droppedPoints: 0, unknownThreads: 0 },
  };
}

/** ch1: m1 nhắc <@U0READER> (ý p1 dựa vào), m2 gọi "Phi" (không ý nào); ch2: một ý chờ tôi, một ý fyi. */
function channels(): MemoChannelInput[] {
  const t1 = buildChannelTranscript({ history: [msg(1, "<@U0READER> duyệt PR"), msg(2, "Phi ơi họp lúc 3h")], replies: new Map(), window });
  const t2 = buildChannelTranscript({ history: [msg(1, "deploy thứ Hai"), msg(2, "nhờ Phi gửi báo cáo")], replies: new Map(), window });
  return [
    { label: "ch1", summary: summary([{ code: "p1", group: "waiting_on_me", text: "Duyệt PR", messageCodes: ["m1"] }]), transcript: t1 },
    {
      label: "ch2",
      summary: summary([
        { code: "p1", group: "waiting_on_me", text: "Gửi báo cáo", messageCodes: ["m2"] },
        { code: "p2", group: "fyi", text: "Deploy thứ Hai", messageCodes: ["m1"] },
      ]),
      transcript: t2,
    },
    { label: "ch3", summary: null, transcript: null },
  ];
}

describe("176 AC-7 người đọc theo workspace", () => {
  it("tin nhắc tên của mỗi channel xét theo mã Slack của người đọc ở workspace đó", async () => {
    const t = (text: string) => buildChannelTranscript({ history: [msg(1, text)], replies: new Map(), window });
    const other: CatchupReader = { slackUserId: "U0OTHER", name: null, callNames: [] };
    const memo = await new MergeMemo(new ScriptedCatchupAi()).run({
      channels: [
        { label: "ch1", summary: null, transcript: t("<@U0READER> xem"), reader },
        { label: "ch2", summary: null, transcript: t("<@U0OTHER> xem"), reader: other },
        { label: "ch3", summary: null, transcript: t("<@U0READER> là mã của người khác ở workspace này"), reader: other },
      ],
      reader,
      window,
    });
    expect(memo.mentions.map((m) => m.channel)).toEqual(["ch1", "ch2"]);
  });
});

describe("gộp memo (172 AC-3, AC-5, AC-6, AC-8)", () => {
  it("một lần gọi với prompt và schema cố định; mã ý có tiền tố channel; channel chưa tóm có trạng thái not_read", async () => {
    const ai = new ScriptedCatchupAi([{ output: { items: [{ group: "waiting_on_me", text: "Duyệt PR (ch1), gửi báo cáo (ch2)", pointCodes: ["ch1-p1", "ch2-p1"] }, { group: "fyi", text: "Deploy", pointCodes: ["ch2-p2"] }] }, model: "claude-x" }]);
    const memo = await new MergeMemo(ai).run({ channels: channels(), reader, window });
    expect(ai.requests).toHaveLength(1);
    expect(ai.requests[0]?.systemPrompt).toBe(MERGE_SYSTEM_PROMPT);
    expect(ai.requests[0]?.outputSchema).toBe(MEMO_SCHEMA);
    const content = JSON.parse(ai.requests[0]?.content ?? "{}");
    expect(content.points.map((p: { code: string }) => p.code)).toEqual(["ch1-p1", "ch2-p1", "ch2-p2"]);
    expect(content.channels).toEqual([{ channel: "ch1", status: "done" }, { channel: "ch2", status: "done" }, { channel: "ch3", status: "not_read" }]);
    expect(ai.requests[0]?.content).not.toMatch(/duyệt PR|họp lúc/);
    expect(memo).toMatchObject({ status: "done", reason: null, aiCalls: 1, model: "claude-x", duplicates: 0, invalidCodes: 0, droppedItems: 0 });
    expect(memo.items.map((i) => i.pointCodes)).toEqual([["ch1-p1", "ch2-p1"], ["ch2-p2"]]);
    expect(memo.droppedPoints).toEqual([]);
    expect(memo.waitingMoved).toEqual([]);
  });

  it("ý không được dẫn → droppedPoints; việc chờ tôi chỉ ở nhóm khác → waitingMoved", async () => {
    const ai = new ScriptedCatchupAi([{ output: { items: [{ group: "fyi", text: "x", pointCodes: ["ch1-p1", "ch9-p1"] }] } }]);
    const memo = await new MergeMemo(ai).run({ channels: channels(), reader, window });
    expect(memo.droppedPoints.map((p) => p.code)).toEqual(["ch2-p1", "ch2-p2"]);
    expect(memo.waitingMoved.map((p) => p.code)).toEqual(["ch1-p1"]);
    expect(memo.invalidCodes).toBe(1);
  });

  it("tin nhắc tên do code lọc: covered khi một ý được memo dẫn dựa vào tin đó", async () => {
    const ai = new ScriptedCatchupAi([{ output: { items: [{ group: "waiting_on_me", text: "x", pointCodes: ["ch1-p1"] }] } }]);
    const memo = await new MergeMemo(ai).run({ channels: channels(), reader, window });
    expect(memo.mentions).toEqual([
      { channel: "ch1", code: "m1", kind: "tag", covered: true },
      { channel: "ch1", code: "m2", kind: "name", covered: false },
      { channel: "ch2", code: "m2", kind: "name", covered: false },
    ]);
  });

  it("đầu ra hỏng → failed bad_output, mọi ý ở droppedPoints, mention không covered", async () => {
    const memo = await new MergeMemo(new ScriptedCatchupAi([{ output: { items: "x" } }])).run({ channels: channels(), reader, window });
    expect([memo.status, memo.reason, memo.droppedPoints.length, memo.aiCalls]).toEqual(["failed", "bad_output", 3, 1]);
    expect(memo.mentions.every((m) => !m.covered)).toBe(true);
  });

  it.each([...CATCHUP_AI_STOP_REASONS])("lỗi dừng %s → stopped", async (reason) => {
    const memo = await new MergeMemo(new ScriptedCatchupAi([{ fail: reason }])).run({ channels: channels(), reader, window });
    expect([memo.status, memo.reason]).toEqual(["stopped", reason]);
  });

  it("lỗi tạm → failed", async () => {
    const memo = await new MergeMemo(new ScriptedCatchupAi([{ fail: "timeout" }])).run({ channels: channels(), reader, window });
    expect([memo.status, memo.reason, memo.aiCalls]).toEqual(["failed", "timeout", 1]);
  });

  it("bước tóm đã dừng, không có ý, huỷ, hay nội dung vượt trần: không gọi AI", async () => {
    const ai = new ScriptedCatchupAi([]);
    const m1 = await new MergeMemo(ai).run({ channels: channels(), reader, window, stopReason: "gateway_changed" });
    expect([m1.status, m1.reason, m1.aiCalls]).toEqual(["stopped", "gateway_changed", 0]);
    const m2 = await new MergeMemo(ai).run({ channels: [{ label: "ch1", summary: summary([]), transcript: null }], reader, window });
    expect([m2.status, m2.reason]).toEqual(["skipped", null]);
    const controller = new AbortController();
    controller.abort();
    const m3 = await new MergeMemo(ai).run({ channels: channels(), reader, window, signal: controller.signal });
    expect([m3.status, m3.reason]).toEqual(["stopped", "aborted"]);
    const big = Array.from({ length: 200 }, (_, i): ChannelPoint => ({ code: `p${i + 1}`, group: "fyi", text: `${i} ${"x".repeat(990)}`, messageCodes: ["m1"] }));
    const m4 = await new MergeMemo(ai).run({ channels: [{ label: "ch1", summary: summary(big), transcript: null }], reader, window });
    expect(MAX_MERGE_CONTENT_CHARS).toBeLessThan(200 * 990);
    expect([m4.status, m4.droppedPoints.length]).toEqual(["too_large", 200]);
    expect(ai.requests).toHaveLength(0);
  });

  it("ý trùng hẳn trong một channel bị bỏ trước khi gộp", async () => {
    const dup = summary([
      { code: "p1", group: "fyi", text: "Deploy", messageCodes: ["m1"] },
      { code: "p2", group: "fyi", text: "deploy", messageCodes: ["m1"] },
    ]);
    const ai = new ScriptedCatchupAi([{ output: { items: [{ group: "fyi", text: "Deploy", pointCodes: ["ch1-p1"] }] } }]);
    const memo = await new MergeMemo(ai).run({ channels: [{ label: "ch1", summary: dup, transcript: null }], reader, window });
    expect([memo.duplicates, memo.points.length, memo.droppedPoints.length]).toEqual([1, 1, 0]);
  });
});
