import { describe, expect, it } from "vitest";
import { LogBatchGate } from "./log-batch-gate.ts";

describe("096 LogBatchGate (D-8, AC-12)", () => {
  it("một lô mỗi người; người khác không bị chặn; leave mở lại; clear làm rỗng", () => {
    const g = new LogBatchGate();
    expect(g.tryEnter(7)).toBe(true);
    expect(g.tryEnter(7)).toBe(false);
    expect(g.isRunning(7)).toBe(true);
    expect(g.tryEnter(8)).toBe(true);
    g.leave(7);
    expect(g.isRunning(7)).toBe(false);
    expect(g.tryEnter(7)).toBe(true);
    g.clear();
    expect([g.isRunning(7), g.isRunning(8)]).toEqual([false, false]);
  });
});
