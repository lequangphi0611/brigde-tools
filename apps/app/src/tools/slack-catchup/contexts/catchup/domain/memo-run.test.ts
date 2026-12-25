import { describe, expect, it } from "vitest";
import { buildChannelTranscript } from "./channel-transcript.ts";
import { memoOutcome, messageRefs, type MemoOutcomeInput } from "./memo-run.ts";

const summary = (points: number, status: "done" | "partial" | "stopped" = "done", stopReason: string | null = null) => ({ status, stopReason, points });
const outcome = (over: Partial<MemoOutcomeInput>) => memoOutcome({ reads: ["ok", "ok"], summaries: [summary(2), summary(1)], merge: { status: "done", reason: null }, ...over });

describe("176 AC-9 kết luận của một lần tạo memo", () => {
  it("đủ mọi phần → done; kỳ nghỉ không có ý nào cũng là done", () => {
    expect(outcome({})).toEqual({ status: "done", reason: null });
    expect(outcome({ summaries: [summary(0), summary(0)], merge: { status: "skipped", reason: null } })).toEqual({ status: "done", reason: null });
  });

  it("thiếu channel, thiếu phần hay gộp hỏng mà vẫn có ý → partial", () => {
    expect(outcome({ reads: ["ok", "slack_error"], summaries: [summary(2)] })).toEqual({ status: "partial", reason: null });
    expect(outcome({ summaries: [summary(2), summary(0, "partial")] })).toEqual({ status: "partial", reason: null });
    expect(outcome({ merge: { status: "failed", reason: "timeout" } })).toEqual({ status: "partial", reason: "timeout" });
    expect(outcome({ merge: { status: "too_large", reason: null } })).toEqual({ status: "partial", reason: "too_large" });
    expect(outcome({ summaries: [summary(2), summary(0, "stopped", "key_rejected")], merge: { status: "stopped", reason: "key_rejected" } })).toEqual({ status: "partial", reason: "key_rejected" });
  });

  it("không đọc được channel nào, hoặc AI không ra ý nào vì lỗi → failed", () => {
    expect(outcome({ reads: ["timeout", "needs_reentry"], summaries: [], merge: { status: "skipped", reason: null } })).toEqual({ status: "failed", reason: "no_channel_read" });
    expect(outcome({ summaries: [summary(0, "stopped", "gateway_changed"), summary(0, "stopped", "gateway_changed")], merge: { status: "stopped", reason: "gateway_changed" } })).toEqual({ status: "failed", reason: "gateway_changed" });
    expect(outcome({ summaries: [summary(0, "partial"), summary(0)], merge: { status: "skipped", reason: null } })).toEqual({ status: "failed", reason: "summary_failed" });
  });
});

describe("176 AC-10 chỗ của tin được dẫn", () => {
  it("chỉ mã, ts và thread; chỉ tin được dẫn", () => {
    const at = (n: number) => `${1_000 + n}.000100`;
    const msg = (n: number, thread: number | null, replyCount = 0) => ({ ts: at(n), threadTs: thread === null ? null : at(thread), replyCount, userId: "U0A", subtype: null, text: `chữ ${n}` });
    const transcript = buildChannelTranscript({
      history: [msg(1, null), msg(2, 2, 1), msg(4, null)],
      replies: new Map([[at(2), [msg(3, 2)]]]),
      window: { rangeStart: 1_000, rangeEnd: 2_000, readStart: 0, lookbackDays: 0 },
    });
    expect(messageRefs(transcript, new Set(["m1", "m2", "m3", "m9"]))).toEqual([
      { code: "m1", ts: at(1), threadTs: null },
      { code: "m2", ts: at(2), threadTs: null },
      { code: "m3", ts: at(3), threadTs: at(2) },
    ]);
  });
});
