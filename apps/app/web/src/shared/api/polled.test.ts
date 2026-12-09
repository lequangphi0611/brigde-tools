import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FetchResult } from "./get-json.ts";
import { loadWithTimeout, toPolled } from "./polled.ts";

const ok = (data: number): FetchResult<number> => ({ kind: "ok", data });

describe("loadWithTimeout", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("trả kết quả của load", async () => {
    await expect(loadWithTimeout(() => Promise.resolve(ok(1)), undefined)).resolves.toEqual(ok(1));
    await expect(loadWithTimeout(() => Promise.resolve({ kind: "not_found" }), undefined)).resolves.toEqual({ kind: "not_found" });
  });

  it("load ném → error", async () => {
    await expect(loadWithTimeout(() => Promise.reject(new Error("x")), undefined)).resolves.toEqual({ kind: "error" });
  });

  it("quá hạn → error và huỷ request bên trong", async () => {
    let inner: AbortSignal | undefined;
    const p = loadWithTimeout(
      (s) => {
        inner = s;
        return new Promise<FetchResult<number>>(() => {});
      },
      undefined,
      100,
    );
    await vi.advanceTimersByTimeAsync(100);
    await expect(p).resolves.toEqual({ kind: "error" });
    expect(inner?.aborted).toBe(true);
  });

  it("signal bên ngoài bị huỷ → huỷ request bên trong", async () => {
    const outer = new AbortController();
    let inner: AbortSignal | undefined;
    const p = loadWithTimeout(
      (s) =>
        new Promise<FetchResult<number>>((_, reject) => {
          inner = s;
          s.addEventListener("abort", () => reject(new Error("aborted")));
        }),
      outer.signal,
    );
    outer.abort();
    await expect(p).resolves.toEqual({ kind: "error" });
    expect(inner?.aborted).toBe(true);
  });

  it("signal bên ngoài đã huỷ từ trước → error, không gọi load", async () => {
    const outer = new AbortController();
    outer.abort();
    const load = vi.fn(() => Promise.resolve(ok(1)));
    await expect(loadWithTimeout(load, outer.signal)).resolves.toEqual({ kind: "error" });
    expect(load).not.toHaveBeenCalled();
  });
});

describe("toPolled", () => {
  it("chưa có dữ liệu: loading, hoặc error khi lần đầu lỗi", () => {
    expect(toPolled(undefined, false)).toEqual({ state: "loading" });
    expect(toPolled(undefined, true)).toEqual({ state: "error" });
  });

  it("có dữ liệu: ok; lỗi nền giữ dữ liệu và bật refreshError", () => {
    expect(toPolled({ kind: "ok", data: 1 }, false)).toEqual({ state: "ok", data: 1, refreshError: false });
    expect(toPolled({ kind: "ok", data: 1 }, true)).toEqual({ state: "ok", data: 1, refreshError: true });
  });

  it("giữ nguyên tham chiếu dữ liệu", () => {
    const data = { a: 1 };
    const p = toPolled({ kind: "ok", data }, false);
    expect(p.state === "ok" && p.data).toBe(data);
  });

  it("404 → not_found; đang not_found mà lỗi → error", () => {
    expect(toPolled({ kind: "not_found" }, false)).toEqual({ state: "not_found" });
    expect(toPolled({ kind: "not_found" }, true)).toEqual({ state: "error" });
  });
});

describe("chu kỳ poll dự phòng (052)", () => {
  it("không còn poll 3 giây: 60 giây khi luồng open, 30 giây khi không", async () => {
    const { pollIntervalMs } = await import("./change-feed/schedule.ts");
    expect(pollIntervalMs("open")).toBe(60_000);
    expect(pollIntervalMs("closed")).toBe(30_000);
    expect(await import("./polled.ts")).not.toHaveProperty("REFRESH_INTERVAL_MS");
  });
});
