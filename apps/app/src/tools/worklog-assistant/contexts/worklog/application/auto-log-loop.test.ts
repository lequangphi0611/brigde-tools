import { describe, expect, it } from "vitest";
import { AUTO_LOG_TICK_MS, AutoLogLoop } from "./auto-log-loop.ts";

function setup(round: () => Promise<void> = async () => {}) {
  const timers: { fn: () => void; ms: number; cancelled: boolean }[] = [];
  const lines: string[] = [];
  let rounds = 0;
  const loop = new AutoLogLoop({
    run: { round: () => ((rounds += 1), round()) },
    log: (l) => lines.push(l),
    schedule: (fn, ms) => {
      const t = { fn, ms, cancelled: false };
      timers.push(t);
      return () => void (t.cancelled = true);
    },
  });
  return { loop, timers, lines, rounds: () => rounds, settle: () => new Promise((r) => setImmediate(r)) };
}

describe("206 AutoLogLoop", () => {
  it("chạy ngay khi start, vòng kế hẹn 30 giây kể từ lúc vòng trước xong; start lần hai không gì", async () => {
    let finish = () => {};
    const s = setup(() => new Promise((r) => (finish = r)));
    s.loop.start();
    s.loop.start();
    expect([s.rounds(), s.timers.length]).toEqual([1, 0]);
    finish();
    await s.settle();
    expect(s.timers.map((t) => t.ms)).toEqual([AUTO_LOG_TICK_MS]);
    s.timers[0]!.fn();
    expect(s.rounds()).toBe(2);
  });

  it("vòng ném lỗi: in mã, không in nội dung lỗi, vẫn hẹn vòng kế", async () => {
    const s = setup(() => Promise.reject(new Error("SM-1 bí mật")));
    s.loop.start();
    await s.settle();
    expect(s.lines).toEqual(["[worklog] AUTO_LOG_FAIL internal"]);
    expect(s.timers).toHaveLength(1);
  });

  it("stop huỷ hẹn; dừng giữa vòng thì không hẹn thêm và không in lỗi do DB đã đóng", async () => {
    const s = setup();
    s.loop.start();
    await s.settle();
    s.loop.stop();
    expect(s.timers[0]!.cancelled).toBe(true);
    const mid = setup(() => Promise.reject(new Error("closed")));
    mid.loop.start();
    mid.loop.stop();
    await mid.settle();
    expect([mid.timers, mid.lines]).toEqual([[], []]);
  });
});
