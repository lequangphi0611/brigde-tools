import { describe, expect, it } from "vitest";
import type { ChannelReadStatus } from "../domain/memo-run.ts";
import { memoErrorsOf } from "./memo-errors.ts";
import type { MemoChannelNotes, MemoResult } from "./memo-repository.port.ts";

const of = (status: MemoResult["status"], reason: string | null, ...reads: ChannelReadStatus[]) =>
  memoErrorsOf(7, { status, reason, channels: reads.map((read) => ({ read }) as MemoChannelNotes) }).map((e) => [e.kind, e.code, e.detail]);

describe("memoErrorsOf (221)", () => {
  it("memo đủ thì không có lỗi; thiếu vì channel quá dài hay token của người dùng cũng không", () => {
    expect(of("done", null, "ok")).toEqual([]);
    expect(of("partial", null, "ok", "too_many_messages", "needs_reentry")).toEqual([]);
  });

  it("Slack hỏng: mỗi lý do một lần dù nhiều channel; AI hỏng: kèm lý do", () => {
    expect(of("partial", null, "ok", "slack_unreachable", "slack_unreachable", "timeout")).toEqual([["external", "slack_failed", "slack_unreachable"], ["external", "slack_failed", "timeout"]]);
    expect(of("partial", "rate_limited", "ok")).toEqual([["external", "ai_failed", "rate_limited"]]);
    expect(of("failed", "no_channel_read", "slack_error")).toEqual([["external", "slack_failed", "slack_error"]]);
  });

  it("memo hỏng mà không do Slack hay AI: lỗi của app, trừ khi token của người dùng không đọc được channel nào", () => {
    expect(of("failed", "internal")).toEqual([["system", "memo_failed", "internal"]]);
    expect(of("failed", "no_channel_read", "needs_reentry")).toEqual([["input", "memo_failed", "no_channel_read"]]);
  });

  it("225: key AI riêng bị từ chối hay hết hạn mức là lỗi thao tác của người đó; key chung, hay AI hỏng kiểu khác, là lỗi của AI", () => {
    const kindOf = (reason: string, key?: "user" | "app") => memoErrorsOf(7, { status: "partial", reason, channels: [] }, key)[0]?.kind;
    for (const reason of ["key_rejected", "access_denied", "rate_limited"]) {
      expect([reason, kindOf(reason, "user"), kindOf(reason, "app"), kindOf(reason)]).toEqual([reason, "input", "external", "external"]);
    }
    expect(kindOf("timeout", "user")).toBe("external");
  });

  it("báo cho chủ memo", () => {
    expect(memoErrorsOf(7, { status: "failed", reason: "internal", channels: [] })).toMatchObject([{ userId: 7, tool: "slack-catchup", source: "memo" }]);
  });
});
