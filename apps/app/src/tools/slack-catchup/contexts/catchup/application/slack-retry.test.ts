import { describe, expect, it } from "vitest";
import type { SlackResult } from "../../../shared/ports/slack-gateway.port.ts";
import { SlackCallBudget, type Wait } from "./slack-retry.ts";

function setup(deadline = 1_000_000) {
  let now = 0;
  const waits: number[] = [];
  const controller = new AbortController();
  const wait: Wait = async (ms) => {
    waits.push(ms);
    now += ms;
  };
  const budget = new SlackCallBudget({ wait, now: () => now, deadline, signal: controller.signal });
  return { budget, waits, controller, advance: (ms: number) => (now += ms) };
}

const limited = (sec: number | null): SlackResult<number> => ({ ok: false, failure: { kind: "rate_limited", retryAfterSec: sec } });

describe("giới hạn tần suất và trần thời gian (145 AC-11, AC-11b)", () => {
  it("chờ Retry-After rồi gọi lại; thiếu thì 30 giây; trần 120", async () => {
    const { budget, waits } = setup();
    const answers = [limited(5), limited(null), limited(900), { ok: true, value: 7 } as const];
    const r = await budget.call(async () => answers.shift()!);
    expect(r).toEqual({ kind: "ok", value: 7 });
    expect(waits).toEqual([5000, 30_000, 120_000]);
    expect(budget.stats).toEqual({ rateLimited: 3, maxRetryAfterSec: 120, waitedMs: 155_000, calls: 4 });
  });

  it("quá 3 lần gọi lại thì trả rate_limited", async () => {
    const { budget, waits } = setup();
    const r = await budget.call(async () => limited(1));
    expect(r).toEqual({ kind: "failed", failure: { kind: "rate_limited", retryAfterSec: 1 } });
    expect(waits).toEqual([1000, 1000, 1000]);
    expect(budget.stats.calls).toBe(4);
  });

  it("lần chờ sẽ vượt hạn tổng thì dừng ngay, không chờ", async () => {
    const { budget, waits } = setup(10_000);
    expect(await budget.call(async () => limited(30))).toEqual({ kind: "stopped", reason: "deadline" });
    expect(waits).toEqual([]);
  });

  it("hết hạn hoặc bị huỷ thì không gửi request", async () => {
    const a = setup(100);
    a.advance(100);
    let sent = 0;
    expect(await a.budget.call(async () => (sent++, { ok: true, value: 1 }))).toEqual({ kind: "stopped", reason: "deadline" });
    const b = setup();
    b.controller.abort();
    expect(await b.budget.call(async () => (sent++, { ok: true, value: 1 }))).toEqual({ kind: "stopped", reason: "aborted" });
    expect(sent).toBe(0);
  });

  it("bị huỷ trong lúc chờ thì không gọi lại", async () => {
    const controller = new AbortController();
    let sent = 0;
    const budget = new SlackCallBudget({ wait: async () => controller.abort(), now: () => 0, deadline: 1_000_000, signal: controller.signal });
    expect(await budget.call(async () => (sent++, limited(5)))).toEqual({ kind: "stopped", reason: "aborted" });
    expect(sent).toBe(1);
  });

  it("request bị cắt vì chạm hạn tổng thì là deadline, không phải lỗi mạng", async () => {
    const { budget, advance } = setup(10_000);
    const r = await budget.call(async (): Promise<SlackResult<number>> => {
      advance(10_000);
      return { ok: false, failure: { kind: "unreachable", reason: "timeout" } };
    });
    expect(r).toEqual({ kind: "stopped", reason: "deadline" });
    const { budget: b2 } = setup();
    expect(await b2.call(async (): Promise<SlackResult<number>> => ({ ok: false, failure: { kind: "unreachable", reason: "timeout" } }))).toEqual({ kind: "failed", failure: { kind: "unreachable", reason: "timeout" } });
  });

  it("lỗi khác không gọi lại", async () => {
    const { budget } = setup();
    expect(await budget.call(async (): Promise<SlackResult<number>> => ({ ok: false, failure: { kind: "slack_error", code: "missing_scope" } }))).toEqual({ kind: "failed", failure: { kind: "slack_error", code: "missing_scope" } });
    expect(budget.stats.calls).toBe(1);
  });
});
