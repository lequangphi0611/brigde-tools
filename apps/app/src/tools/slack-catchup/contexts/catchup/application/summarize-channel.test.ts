import { describe, expect, it } from "vitest";
import { ScriptedCatchupAi } from "../../../test-harness/scripted-catchup-ai.ts";
import { CHANNEL_NOTES_SCHEMA } from "../domain/channel-notes.ts";
import { buildChannelTranscript, type TranscriptSource } from "../domain/channel-transcript.ts";
import { MIN_CHUNK_CHARS } from "../domain/summary-chunks.ts";
import { SUMMARY_SYSTEM_PROMPT, type CatchupReader } from "../domain/summary-prompt.ts";
import type { VnDateWindow } from "../domain/vn-date-window.ts";
import { CATCHUP_AI_STOP_REASONS, type CatchupAiCall, type CatchupAiFailureReason, type CatchupAiRequest } from "./catchup-ai.port.ts";
import { SummarizeChannel } from "./summarize-channel.ts";

const DAY = 86_400;
const start = 1_800_000_000;
const window: VnDateWindow = { rangeStart: start, rangeEnd: start + 7 * DAY, readStart: start - 30 * DAY, lookbackDays: 30 };
const reader: CatchupReader = { slackUserId: "U0READER", name: "Phi", callNames: [] };
const ts = (s: number): string => `${s}.000100`;
const msg = (t: number, text: string, extra: Partial<TranscriptSource> = {}): TranscriptSource => ({ ts: ts(t), threadTs: null, replyCount: 0, userId: "U0A", subtype: null, text, ...extra });

/** m1 lẻ, thread m2 (m2, m3), thread m4 (m4, m5): một phần. */
function smallTranscript() {
  const history = [msg(start + 1, "lẻ"), msg(start + 2, "gốc A", { threadTs: ts(start + 2), replyCount: 1 }), msg(start + 4, "gốc B", { threadTs: ts(start + 4), replyCount: 1 })];
  const replies = new Map([
    [ts(start + 2), [msg(start + 3, "trả lời A", { threadTs: ts(start + 2) })]],
    [ts(start + 4), [msg(start + 5, "trả lời B", { threadTs: ts(start + 4) })]],
  ]);
  return buildChannelTranscript({ history, replies, window });
}

/** Năm tin lẻ dài nhất: ba phần ở ngân sách MIN_CHUNK_CHARS ([m1, m2], [m3, m4], [m5]). */
function threeChunkTranscript() {
  const long = "x".repeat(4_000);
  return buildChannelTranscript({ history: [1, 2, 3, 4, 5].map((i) => msg(start + i, long)), replies: new Map(), window });
}

const contentOf = (r: CatchupAiRequest | undefined): { task: string; messages: { code: string }[]; threadsToJudge: string[] } => JSON.parse(r?.content ?? "{}");

describe("tóm từng channel (171 AC-5, AC-6, AC-7)", () => {
  it("một phần, đủ phán quyết: một lần gọi với system prompt, schema cố định; ý có mã p<n>", async () => {
    const ai = new ScriptedCatchupAi([
      {
        output: {
          points: [
            { group: "waiting_on_me", text: "A cần Phi duyệt", messageCodes: ["m3"] },
            { group: "fyi", text: "thông báo", messageCodes: ["m1"] },
          ],
          threads: [
            { threadCode: "m2", verdict: "has_points" },
            { threadCode: "m4", verdict: "nothing" },
          ],
        },
        model: "claude-x",
      },
    ]);
    const s = await new SummarizeChannel(ai).run({ transcript: smallTranscript(), reader, window });
    expect(ai.requests).toHaveLength(1);
    expect(ai.requests[0]?.systemPrompt).toBe(SUMMARY_SYSTEM_PROMPT);
    expect(ai.requests[0]?.outputSchema).toBe(CHANNEL_NOTES_SCHEMA);
    expect(contentOf(ai.requests[0]).threadsToJudge).toEqual(["m2", "m4"]);
    expect(s.status).toBe("done");
    expect(s.stopReason).toBeNull();
    expect(s.model).toBe("claude-x");
    expect(s.points).toEqual([
      { code: "p1", group: "waiting_on_me", text: "A cần Phi duyệt", messageCodes: ["m3"] },
      { code: "p2", group: "fyi", text: "thông báo", messageCodes: ["m1"] },
    ]);
    expect(s.verdicts).toEqual([
      { threadCode: "m2", verdict: "has_points" },
      { threadCode: "m4", verdict: "nothing" },
    ]);
    expect(s.coverage).toEqual({
      messages: 5,
      threads: 2,
      truncated: 0,
      chunks: 1,
      chunksFailed: 0,
      chunksNotRun: 0,
      aiCalls: 1,
      retries: 0,
      threadsUnjudged: [],
      threadsWithoutPoints: ["m4"],
      messagesUnsummarized: 0,
      messagesUncited: 3,
      invalidCodes: 0,
      droppedPoints: 0,
      unknownThreads: 0,
    });
  });

  it("thread thiếu phán quyết → hỏi lại đúng một lần với chỉ tin của thread đó", async () => {
    const ai = new ScriptedCatchupAi([
      { output: { points: [], threads: [{ threadCode: "m2", verdict: "nothing" }] } },
      { output: { points: [{ group: "decided", text: "chốt B", messageCodes: ["m5"] }], threads: [{ threadCode: "m4", verdict: "has_points" }] } },
    ]);
    const s = await new SummarizeChannel(ai).run({ transcript: smallTranscript(), reader, window });
    expect(ai.requests).toHaveLength(2);
    const retry = contentOf(ai.requests[1]);
    expect(retry.task).toBe("judge_missing_threads");
    expect(retry.threadsToJudge).toEqual(["m4"]);
    expect(retry.messages.map((m) => m.code)).toEqual(["m4", "m5"]);
    expect(s.verdicts).toEqual([
      { threadCode: "m2", verdict: "nothing" },
      { threadCode: "m4", verdict: "has_points" },
    ]);
    expect(s.points.map((p) => [p.code, p.text])).toEqual([["p1", "chốt B"]]);
    expect([s.coverage.aiCalls, s.coverage.retries, s.coverage.threadsUnjudged]).toEqual([2, 1, []]);
  });

  it("hỏi lại vẫn thiếu (hoặc lần hỏi lại lỗi tạm) → thread vào threadsUnjudged, không hỏi thêm", async () => {
    for (const second of [{ output: { points: [], threads: [] } }, { fail: "timeout" as const }]) {
      const ai = new ScriptedCatchupAi([{ output: { points: [], threads: [] } }, second]);
      const s = await new SummarizeChannel(ai).run({ transcript: smallTranscript(), reader, window });
      expect(ai.requests).toHaveLength(2);
      expect(s.status).toBe("done");
      expect(s.coverage.threadsUnjudged).toEqual(["m2", "m4"]);
      expect(s.coverage.messagesUnsummarized).toBe(0);
    }
  });

  it("lỗi tạm ở một phần: phần đó hỏng, tóm tiếp phần sau, status partial; tin của phần hỏng đếm messagesUnsummarized", async () => {
    const ai = new ScriptedCatchupAi([
      { output: { points: [{ group: "fyi", text: "một", messageCodes: ["m1"] }], threads: [] } },
      { fail: "bad_output" },
      { output: { points: [{ group: "fyi", text: "ba", messageCodes: ["m5"] }], threads: [] } },
    ]);
    const s = await new SummarizeChannel(ai).run({ transcript: threeChunkTranscript(), reader, window, chunkChars: MIN_CHUNK_CHARS });
    expect(s.status).toBe("partial");
    expect(s.points.map((p) => [p.code, p.text])).toEqual([["p1", "một"], ["p2", "ba"]]);
    expect([s.coverage.chunks, s.coverage.chunksFailed, s.coverage.chunksNotRun, s.coverage.messagesUnsummarized, s.coverage.aiCalls]).toEqual([3, 1, 0, 2, 3]);
  });

  it("177 AC-7 thread không có ý nào: AI nói không có gì, hoặc nói có ý mà không đưa ý dùng được; thread chưa phán quyết thì không tính", async () => {
    const run = async (output: object, retry?: object) => {
      const ai = new ScriptedCatchupAi([{ output }, ...(retry ? [{ output: retry }] : [])]);
      return (await new SummarizeChannel(ai).run({ transcript: smallTranscript(), reader, window })).coverage;
    };
    const verdicts = (a: string, b: string) => [{ threadCode: "m2", verdict: a }, { threadCode: "m4", verdict: b }];
    const lost = { group: "fyi", text: "x", messageCodes: ["m77"] };
    expect(await run({ points: [lost], threads: verdicts("nothing", "has_points") })).toMatchObject({ threadsWithoutPoints: ["m2", "m4"], messagesUncited: 5, droppedPoints: 1 });
    expect(await run({ points: [{ ...lost, messageCodes: ["m3"] }, { ...lost, messageCodes: ["m4"] }], threads: verdicts("nothing", "nothing") })).toMatchObject({ threadsWithoutPoints: [], messagesUncited: 3 });
    expect(await run({ points: [], threads: [{ threadCode: "m2", verdict: "nothing" }] }, { points: [], threads: [] })).toMatchObject({ threadsWithoutPoints: ["m2"], threadsUnjudged: ["m4"] });
  });

  it("177 AC-7 tin không được dẫn: không tính tin của phần lỗi hay tin bối cảnh trước khoảng ngày", async () => {
    const ai = new ScriptedCatchupAi([{ output: { points: [], threads: [] } }, { fail: "bad_output" }, { output: { points: [{ group: "fyi", text: "ba", messageCodes: ["m5"] }], threads: [] } }]);
    const failed = await new SummarizeChannel(ai).run({ transcript: threeChunkTranscript(), reader, window, chunkChars: MIN_CHUNK_CHARS });
    expect([failed.coverage.messagesUncited, failed.coverage.messagesUnsummarized]).toEqual([2, 2]);
    const old = msg(start - DAY, "gốc cũ", { threadTs: ts(start - DAY), replyCount: 1 });
    const transcript = buildChannelTranscript({ history: [old], replies: new Map([[old.ts, [msg(start + 1, "trả lời mới", { threadTs: old.ts })]]]), window });
    const s = await new SummarizeChannel(new ScriptedCatchupAi([{ output: { points: [], threads: [{ threadCode: "m1", verdict: "nothing" }] } }])).run({ transcript, reader, window });
    expect([s.coverage.threadsWithoutPoints, s.coverage.messagesUncited]).toEqual([["m1"], 1]);
  });

  it("đầu ra sai dạng ở mức gốc tính như bad_output (lỗi tạm)", async () => {
    const ai = new ScriptedCatchupAi([{ output: "không phải JSON object" }]);
    const s = await new SummarizeChannel(ai).run({ transcript: smallTranscript(), reader, window });
    expect([s.status, s.coverage.chunksFailed, s.coverage.messagesUnsummarized, s.coverage.threadsUnjudged]).toEqual(["partial", 1, 5, ["m2", "m4"]]);
  });

  it.each([...CATCHUP_AI_STOP_REASONS])("lỗi dừng %s: không gọi thêm, status stopped, phần còn lại chưa chạy", async (reason: CatchupAiFailureReason) => {
    const ai = new ScriptedCatchupAi([{ output: { points: [{ group: "fyi", text: "một", messageCodes: ["m1"] }], threads: [] } }, { fail: reason }, { output: { points: [], threads: [] } }]);
    const s = await new SummarizeChannel(ai).run({ transcript: threeChunkTranscript(), reader, window, chunkChars: MIN_CHUNK_CHARS });
    expect(ai.requests).toHaveLength(2);
    expect([s.status, s.stopReason]).toEqual(["stopped", reason]);
    expect(s.points.map((p) => p.text)).toEqual(["một"]);
    expect([s.coverage.chunksFailed, s.coverage.chunksNotRun, s.coverage.messagesUnsummarized]).toEqual([0, 2, 3]);
  });

  it("khoá gateway lệch ngay lần đầu: không ý nào, mọi tin chưa tóm", async () => {
    const ai = new ScriptedCatchupAi([{ fail: "gateway_changed" }]);
    const s = await new SummarizeChannel(ai).run({ transcript: smallTranscript(), reader, window });
    expect([s.status, s.stopReason, s.points, s.coverage.messagesUnsummarized, s.coverage.threadsUnjudged]).toEqual(["stopped", "gateway_changed", [], 5, ["m2", "m4"]]);
    expect([s.coverage.chunks, s.coverage.chunksFailed, s.coverage.chunksNotRun, s.coverage.aiCalls]).toEqual([1, 0, 1, 1]);
  });

  it("lỗi dừng ở lần hỏi lại: giữ ý của lần đầu, không chạy phần sau", async () => {
    const ai = new ScriptedCatchupAi([{ output: { points: [{ group: "fyi", text: "một", messageCodes: ["m1"] }], threads: [] } }, { fail: "rate_limited" }]);
    const s = await new SummarizeChannel(ai).run({ transcript: smallTranscript(), reader, window });
    expect([s.status, s.stopReason, s.points.length, s.coverage.threadsUnjudged]).toEqual(["stopped", "rate_limited", 1, ["m2", "m4"]]);
  });

  it("signal đã huỷ trước khi chạy: không gọi AI, stopped aborted", async () => {
    const ai = new ScriptedCatchupAi([{ output: { points: [], threads: [] } }]);
    const ctl = new AbortController();
    ctl.abort();
    const s = await new SummarizeChannel(ai).run({ transcript: smallTranscript(), reader, window, signal: ctl.signal });
    expect(ai.requests).toHaveLength(0);
    expect([s.status, s.stopReason, s.coverage.aiCalls, s.coverage.chunksNotRun, s.coverage.retries]).toEqual(["stopped", "aborted", 0, 1, 0]);
  });

  it("thread chia nhiều phần: được phán quyết ở một phần là đủ; ý của mọi phần đều giữ", async () => {
    const long = "y".repeat(3_000);
    const root = msg(start + 1, "gốc", { threadTs: ts(start + 1), replyCount: 5 });
    const replies = Array.from({ length: 5 }, (_, i) => msg(start + 2 + i, long, { threadTs: ts(start + 1) }));
    const transcript = buildChannelTranscript({ history: [root], replies: new Map([[root.ts, replies]]), window });
    const ai = new ScriptedCatchupAi([
      { output: { points: [{ group: "open_issue", text: "đầu", messageCodes: ["m2"] }], threads: [{ threadCode: "m1", verdict: "has_points" }] } },
      { output: { points: [], threads: [{ threadCode: "m1", verdict: "nothing" }] } },
      { fail: "timeout" },
    ]);
    const s = await new SummarizeChannel(ai).run({ transcript, reader, window, chunkChars: MIN_CHUNK_CHARS });
    expect(s.coverage.chunks).toBe(3);
    expect(s.verdicts).toEqual([{ threadCode: "m1", verdict: "has_points" }]);
    expect(s.coverage.threadsUnjudged).toEqual([]);
    expect(s.coverage.messagesUnsummarized).toBe(1);
    expect(s.status).toBe("partial");
  });

  it("thread chia nhiều phần đã có phán quyết ở phần trước: phần sau không phán quyết lại thì không hỏi lại", async () => {
    const long = "y".repeat(3_000);
    const root = msg(start + 1, "gốc", { threadTs: ts(start + 1), replyCount: 5 });
    const replies = Array.from({ length: 5 }, (_, i) => msg(start + 2 + i, long, { threadTs: ts(start + 1) }));
    const transcript = buildChannelTranscript({ history: [root], replies: new Map([[root.ts, replies]]), window });
    const ai = new ScriptedCatchupAi([
      { output: { points: [], threads: [{ threadCode: "m1", verdict: "nothing" }] } },
      { output: { points: [], threads: [] } },
      { output: { points: [], threads: [] } },
    ]);
    const s = await new SummarizeChannel(ai).run({ transcript, reader, window, chunkChars: MIN_CHUNK_CHARS });
    expect(ai.requests.map((r) => contentOf(r).task)).toEqual(["summarize_channel", "summarize_channel", "summarize_channel"]);
    expect([s.coverage.retries, s.coverage.threadsUnjudged, s.status]).toEqual([0, [], "done"]);
  });

  it("176 AC-5 chạy song song: đủ số phần cùng lúc, mã ý theo thứ tự phần dù phần sau xong trước, báo tiến độ", async () => {
    const pending: Array<(call: CatchupAiCall) => void> = [];
    const started: string[] = [];
    const ai = { call: (r: CatchupAiRequest) => new Promise<CatchupAiCall>((resolve) => (started.push(contentOf(r).messages[0]!.code), pending.push(resolve))) };
    const progress: string[] = [];
    const running = new SummarizeChannel(ai).run({ transcript: threeChunkTranscript(), reader, window, chunkChars: MIN_CHUNK_CHARS, concurrency: 3, onProgress: (p) => void progress.push(`${p.done}/${p.total}`) });
    expect(started).toEqual(["m1", "m3", "m5"]);
    for (const [i, code] of [[2, "m5"], [0, "m1"], [1, "m3"]] as const) {
      pending[i]!({ ok: true, output: { points: [{ group: "fyi", text: code, messageCodes: [code] }], threads: [] }, model: null });
      await new Promise((r) => setTimeout(r, 0));
    }
    const s = await running;
    expect(s.points.map((p) => [p.code, p.text])).toEqual([["p1", "m1"], ["p2", "m3"], ["p3", "m5"]]);
    expect([s.status, s.coverage.aiCalls, progress]).toEqual(["done", 3, ["0/3", "1/3", "2/3", "3/3"]]);
  });

  it("176 AC-5 lỗi dừng khi chạy song song: phần chưa gửi không đếm là một lần gọi AI", async () => {
    const answers: CatchupAiCall[] = [{ ok: false, reason: "key_rejected" }, { ok: false, reason: "key_rejected" }, { ok: false, reason: "key_rejected", sent: false }];
    const s = await new SummarizeChannel({ call: async () => answers.shift()! }).run({ transcript: threeChunkTranscript(), reader, window, chunkChars: MIN_CHUNK_CHARS, concurrency: 3 });
    expect([s.status, s.stopReason, s.coverage.chunksNotRun, s.coverage.chunksFailed, s.coverage.aiCalls]).toEqual(["stopped", "key_rejected", 3, 0, 2]);
  });

  it("mã tin lạ, ý bị bỏ, phán quyết lạ được cộng dồn vào độ phủ; bản ghi rỗng không gọi AI", async () => {
    const ai = new ScriptedCatchupAi([
      { output: { points: [{ group: "fyi", text: "x", messageCodes: ["m77"] }], threads: [{ threadCode: "m9", verdict: "nothing" }, { threadCode: "m2", verdict: "nothing" }, { threadCode: "m4", verdict: "nothing" }] } },
    ]);
    const s = await new SummarizeChannel(ai).run({ transcript: smallTranscript(), reader, window });
    expect([s.coverage.invalidCodes, s.coverage.droppedPoints, s.coverage.unknownThreads]).toEqual([1, 1, 1]);
    const empty = new ScriptedCatchupAi();
    const e = await new SummarizeChannel(empty).run({ transcript: buildChannelTranscript({ history: [], replies: new Map(), window }), reader, window });
    expect(empty.requests).toHaveLength(0);
    expect([e.status, e.points, e.coverage.chunks]).toEqual(["done", [], 0]);
  });
});
