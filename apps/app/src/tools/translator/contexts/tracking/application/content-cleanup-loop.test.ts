import { beforeEach, describe, expect, it } from "vitest";
import type { ErrorReport } from "../../../../../shared/ports/error-reporter.port.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { formatCleanupLine, formatCleanupRuleLine } from "./content-cleanup-line.ts";
import { CLEANUP_CHECK_MS, CLEANUP_FIRST_CHECK_MS, ContentCleanupLoop } from "./content-cleanup-loop.ts";
import type { CleanupRun } from "./content-cleanup-store.port.ts";

const RUN: CleanupRun = { startedAt: "2026-12-01T03:00:00.000Z", finishedAt: "2026-12-01T03:00:01.500Z", cleaned: 12, bytes: 3400, cacheEntries: 5, cacheBytes: 600, unconfirmed: 2, githubFailed: null };
const RULE = { afterDays: 30, enabledAt: "2026-12-01T00:00:00.000Z", enabledBy: 7, includesCache: true };

describe("ContentCleanupLoop (230 AC-10)", () => {
  let clock: ControllableClock;
  let rule: typeof RULE | null;
  let last: CleanupRun | null;
  let result: () => Promise<CleanupRun | null>;
  let runs: number;
  let running: boolean;
  let stopped: number;
  let lines: string[];
  let errors: ErrorReport[];
  let timers: Array<{ fn: () => void; ms: number }>;
  let loop: ContentCleanupLoop;
  const tick = async () => {
    timers.shift()!.fn();
    await new Promise((r) => setImmediate(r));
  };

  beforeEach(() => {
    clock = new ControllableClock();
    clock.set("2026-12-01T03:00:00Z");
    [rule, last, runs, running, stopped, lines, errors, timers] = [RULE, null, 0, false, 0, [], [], []];
    result = async () => (last = { ...RUN, startedAt: clock.now().toISOString(), finishedAt: clock.now().toISOString() });
    loop = new ContentCleanupLoop({
      cleanup: { run: () => (runs++, result()), stop: () => void stopped++, isRunning: () => running },
      store: { rule: () => rule, lastRun: () => last },
      clock, log: (l) => void lines.push(l), errors: { report: (e) => void errors.push(e) },
      schedule: (fn, ms) => { const t = { fn, ms }; timers.push(t); return () => void (timers = timers.filter((x) => x !== t)); },
    });
  });

  it("chờ poller quét vòng đầu, rồi mỗi ngày giờ VN một lượt; không chạy ngay lúc app lên", async () => {
    loop.start();
    loop.start();
    expect([runs, timers.map((t) => t.ms)]).toEqual([0, [CLEANUP_FIRST_CHECK_MS]]);
    await tick();
    expect([runs, lines, timers.map((t) => t.ms)]).toEqual([1, ["[cleanup] OK cleaned=12 bytes=3400 cache=5 cacheBytes=600 unconfirmed=2 ms=0"], [CLEANUP_CHECK_MS]]);
    clock.set("2026-12-01T16:59:00Z"); // vẫn ngày 1 giờ VN
    await tick();
    expect(runs).toBe(1);
    clock.set("2026-12-01T17:00:00Z");
    await tick();
    expect(runs).toBe(2);
  });

  it("đang tắt thì không chạy; không hỏi được GitHub thì giờ sau làm lại và trang Lỗi biết", async () => {
    rule = null;
    loop.start();
    await tick();
    expect(runs).toBe(0);
    rule = RULE;
    const ok = result;
    result = async () => (last = { ...RUN, githubFailed: "network" });
    await tick();
    expect([lines, errors]).toEqual([["[cleanup] PARTIAL cleaned=12 bytes=3400 cache=5 cacheBytes=600 unconfirmed=2 github=network ms=1500"], [{ kind: "external", tool: "translator", code: "github_failed", detail: "network", source: "cleanup", userId: null }]]);
    result = ok;
    await tick();
    expect(runs).toBe(2);
  });

  it("lượt dọn ném lỗi thì ghi mã và hẹn tiếp; dừng thì huỷ hẹn, dừng cả lượt đang chạy, và im", async () => {
    loop.start();
    result = async () => { throw new Error("chữ của issue"); };
    await tick();
    expect([lines, errors.map((e) => e.code), timers.length]).toEqual([["[cleanup] FAIL internal"], ["cleanup_failed"], 1]);
    loop.stop();
    expect([timers, stopped]).toEqual([[], 1]);
    await loop.runNow();
    expect([lines.length, errors.length]).toEqual([1, 1]);
  });

  it("bấm lưu lúc đang có lượt chạy thì không gọi chồng", async () => {
    running = true;
    await loop.runNow();
    expect(runs).toBe(0);
  });

  it("dòng log chỉ có số và mã", () => {
    expect(formatCleanupLine(RUN)).toBe("[cleanup] OK cleaned=12 bytes=3400 cache=5 cacheBytes=600 unconfirmed=2 ms=1500");
    expect(formatCleanupRuleLine({ kind: "ok", rule: RULE, changed: true }, 7)).toBe("[cleanup] RULE on days=30 cache=on by=7");
    expect(formatCleanupRuleLine({ kind: "ok", rule: { ...RULE, includesCache: false }, changed: true }, 7)).toBe("[cleanup] RULE on days=30 cache=off by=7");
    expect(formatCleanupRuleLine({ kind: "ok", rule: null, changed: true }, 7)).toBe("[cleanup] RULE off by=7");
    expect([formatCleanupRuleLine({ kind: "ok", rule: RULE, changed: false }, 7), formatCleanupRuleLine({ kind: "preview_required" }, 7)]).toEqual([null, null]);
  });
});
