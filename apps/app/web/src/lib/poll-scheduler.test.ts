import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FetchResult } from "../api/client.ts";
import { createPollScheduler, nextPolled, sameJson, type Polled } from "./poll-scheduler.ts";

const ok = (data: number): FetchResult<number> => ({ kind: "ok", data });

function setup(opts: { visible?: boolean; load?: (s: AbortSignal) => Promise<FetchResult<number>>; timeoutMs?: number } = {}) {
  const state = { visible: opts.visible ?? true };
  const load = vi.fn(opts.load ?? (() => Promise.resolve(ok(1))));
  const results: Array<FetchResult<number>> = [];
  const scheduler = createPollScheduler<number>({
    load,
    onResult: (r) => results.push(r),
    isVisible: () => state.visible,
    ...(opts.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
  });
  return { state, load, results, scheduler };
}

describe("createPollScheduler", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("tải ngay rồi mỗi 3 giây", async () => {
    const { load, results, scheduler } = setup();
    scheduler.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3000);
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(6000);
    expect(load).toHaveBeenCalledTimes(4);
    expect(results).toHaveLength(4);
    scheduler.dispose();
  });

  it("tab ẩn thì không đặt chu kỳ; dừng khi chuyển ẩn; hiện lại thì tải ngay", async () => {
    const { state, load, scheduler } = setup();
    scheduler.start();
    await vi.advanceTimersByTimeAsync(3000);
    expect(load).toHaveBeenCalledTimes(2);
    state.visible = false;
    scheduler.visibilityChanged();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(load).toHaveBeenCalledTimes(2);
    state.visible = true;
    scheduler.visibilityChanged();
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(3000);
    expect(load).toHaveBeenCalledTimes(4);
    scheduler.dispose();
  });

  it("bắt đầu khi tab ẩn: tải một lần, không chu kỳ", async () => {
    const { load, scheduler } = setup({ visible: false });
    scheduler.start();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(load).toHaveBeenCalledTimes(1);
    scheduler.dispose();
  });

  it("không chồng request khi request trước chưa xong", async () => {
    let resolve!: (r: FetchResult<number>) => void;
    const { load, results, scheduler } = setup({ load: () => new Promise((r) => (resolve = r)) });
    scheduler.start();
    await vi.advanceTimersByTimeAsync(9000);
    expect(load).toHaveBeenCalledTimes(1);
    resolve(ok(7));
    await vi.advanceTimersByTimeAsync(0);
    expect(results).toEqual([ok(7)]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(load).toHaveBeenCalledTimes(2);
    scheduler.dispose();
  });

  it("quá timeout: kết quả error, huỷ signal, rồi tải tiếp được", async () => {
    const signals: AbortSignal[] = [];
    const { load, results, scheduler } = setup({ load: (s) => (signals.push(s), new Promise(() => {})), timeoutMs: 10_000 });
    scheduler.start();
    await vi.advanceTimersByTimeAsync(9999);
    expect(results).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(results).toEqual([{ kind: "error" }]);
    expect(signals[0]?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(3000);
    expect(load).toHaveBeenCalledTimes(2);
    scheduler.dispose();
  });

  it("load ném lỗi thì thành error", async () => {
    const { results, scheduler } = setup({ load: () => Promise.reject(new Error("x")) });
    scheduler.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(results).toEqual([{ kind: "error" }]);
    scheduler.dispose();
  });

  it("dispose dọn timer, huỷ request đang bay và bỏ kết quả muộn", async () => {
    let resolve!: (r: FetchResult<number>) => void;
    let signal!: AbortSignal;
    const { load, results, scheduler } = setup({ load: (s) => ((signal = s), new Promise((r) => (resolve = r))) });
    scheduler.start();
    await vi.advanceTimersByTimeAsync(0);
    scheduler.dispose();
    expect(signal.aborted).toBe(true);
    resolve(ok(1));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(results).toEqual([]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    scheduler.visibilityChanged();
    await vi.advanceTimersByTimeAsync(3000);
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("sameJson", () => {
  it("so theo nội dung", () => {
    expect(sameJson({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(sameJson({ a: 1 }, { a: 2 })).toBe(false);
  });
});

describe("nextPolled", () => {
  const loading: Polled<{ n: number }> = { state: "loading" };
  const okState = (n: number, refreshError = false): Polled<{ n: number }> => ({ state: "ok", data: { n }, refreshError });

  it("ok đầu tiên -> ok; JSON không đổi giữ nguyên tham chiếu (cả data lẫn state)", () => {
    const a = nextPolled(loading, { kind: "ok", data: { n: 1 } });
    expect(a).toEqual(okState(1));
    expect(nextPolled(a, { kind: "ok", data: { n: 1 } })).toBe(a);
    const b = nextPolled(a, { kind: "ok", data: { n: 2 } });
    expect(b).toEqual(okState(2));
  });

  it("ok không đổi sau refreshError: xoá cờ nhưng giữ tham chiếu data", () => {
    const prev = okState(1, true);
    const next = nextPolled(prev, { kind: "ok", data: { n: 1 } });
    expect(next).toEqual(okState(1));
    expect(next.state === "ok" && next.data).toBe(prev.state === "ok" && prev.data);
  });

  it("lỗi nền khi đã có dữ liệu: giữ dữ liệu + refreshError, lặp lại giữ tham chiếu", () => {
    const e = nextPolled(okState(1), { kind: "error" });
    expect(e).toEqual(okState(1, true));
    expect(nextPolled(e, { kind: "error" })).toBe(e);
  });

  it("lỗi lần đầu -> error; not_found thắng mọi trạng thái", () => {
    const e = nextPolled(loading, { kind: "error" });
    expect(e).toEqual({ state: "error" });
    expect(nextPolled(e, { kind: "error" })).toBe(e);
    const nf = nextPolled(okState(1), { kind: "not_found" });
    expect(nf).toEqual({ state: "not_found" });
    expect(nextPolled(nf, { kind: "not_found" })).toBe(nf);
  });
});
