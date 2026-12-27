import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONNECT_TIMEOUT_MS, createFeedCore } from "./feed-core.ts";
import type { FeedStatus } from "./types.ts";

function streamOf(): { body: ReadableStream<Uint8Array>; push: (s: string) => void; end: () => void } {
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c) });
  const enc = new TextEncoder();
  return { body, push: (s) => ctl.enqueue(enc.encode(s)), end: () => ctl.close() };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

describe("createFeedCore (D-7)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function make(responses: Array<() => Response | Promise<Response>>) {
    const statuses: FeedStatus[] = [];
    const changes: string[][] = [];
    const fetchMock = vi.fn((..._a: Parameters<typeof fetch>) => {
      const next = responses.shift();
      // Hết câu trả lời: treo tới khi bị huỷ, như `fetch` thật.
      if (!next) return new Promise<Response>((_, reject) => _a[1]?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
      return Promise.resolve(next());
    });
    const core = createFeedCore({
      fetch: fetchMock as unknown as typeof fetch,
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      random: () => 0.5,
      onStatus: (s) => statuses.push(s),
      onChange: (t) => changes.push([...t]),
    });
    return { core, statuses, changes, fetchMock };
  }

  it("open, nhận change, bỏ qua ping/retry", async () => {
    const s = streamOf();
    const { core, statuses, changes } = make([() => new Response(s.body, { status: 200 })]);
    core.start();
    await flush();
    expect(statuses).toEqual(["open"]);
    s.push("retry: 2000\n\n: ping\n\nevent: change\ndata: {\"topics\":[\"translator.issues\"]}\n\n");
    await flush();
    expect(changes).toEqual([["translator.issues"]]);
  });

  it("luồng đóng → closed, nối lại sau 1, 2, 4, 8, 10, 10 giây khi lỗi liên tiếp", async () => {
    const s = streamOf();
    const fail = (): Response => new Response("{}", { status: 503 });
    const { core, statuses, fetchMock } = make([() => new Response(s.body, { status: 200 }), fail, fail, fail, fail, fail, fail]);
    core.start();
    await flush();
    s.end();
    await flush();
    expect(statuses).toEqual(["open", "closed"]);
    const calls = (): number => fetchMock.mock.calls.length;
    expect(calls()).toBe(1);
    for (const [ms, expected] of [[1000, 2], [2000, 3], [4000, 4], [8000, 5], [10_000, 6], [10_000, 7]] as const) {
      await vi.advanceTimersByTimeAsync(ms - 1);
      await flush();
      expect(calls()).toBe(expected - 1);
      await vi.advanceTimersByTimeAsync(1);
      await flush();
      expect(calls()).toBe(expected);
    }
    // không nháy connecting mỗi lần thử lại
    expect(statuses).toEqual(["open", "closed"]);
  });

  it("server không trả lời lúc nối: quá hạn thì closed rồi nối lại; reconnect bị treo cũng vậy (196)", async () => {
    const { core, statuses, fetchMock } = make([]);
    core.start();
    await vi.advanceTimersByTimeAsync(CONNECT_TIMEOUT_MS - 1);
    expect(core.status()).toBe("connecting");
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(statuses).toEqual(["closed"]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    core.reconnect();
    await flush();
    await vi.advanceTimersByTimeAsync(CONNECT_TIMEOUT_MS);
    await flush();
    expect(statuses).toEqual(["closed", "connecting", "closed"]);
  });

  it("401/403: unauthenticated và dừng; reconnect nối lại với cookie mới", async () => {
    const s = streamOf();
    const { core, statuses, fetchMock } = make([() => new Response("{}", { status: 401 }), () => new Response(s.body, { status: 200 })]);
    core.start();
    await flush();
    expect(statuses).toEqual(["unauthenticated"]);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    core.reconnect();
    await flush();
    expect(statuses).toEqual(["unauthenticated", "connecting", "open"]);
  });

  it("403 cũng dừng", async () => {
    const { core, statuses } = make([() => new Response("{}", { status: 403 })]);
    core.start();
    await flush();
    expect(statuses).toEqual(["unauthenticated"]);
  });

  it("lỗi mạng → closed rồi nối lại; luồng im quá lâu bị coi là chết", async () => {
    const s = streamOf();
    const { core, statuses, fetchMock } = make([() => Promise.reject(new Error("net")) as unknown as Response, () => new Response(s.body, { status: 200 })]);
    core.start();
    await flush();
    expect(statuses).toEqual(["closed"]);
    await vi.advanceTimersByTimeAsync(1000);
    await flush();
    expect(statuses).toEqual(["closed", "open"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(70_000);
    await flush();
    expect(statuses).toEqual(["closed", "open", "closed"]);
  });

  it("reconnect khi đang open: huỷ luồng cũ, nối luồng mới", async () => {
    const a = streamOf();
    const b = streamOf();
    const { core, statuses, changes } = make([() => new Response(a.body, { status: 200 }), () => new Response(b.body, { status: 200 })]);
    core.start();
    await flush();
    core.reconnect();
    await flush();
    expect(statuses).toEqual(["open", "connecting", "open"]);
    b.push('event: change\ndata: {"topics":["admin.members"]}\n\n');
    await flush();
    expect(changes).toEqual([["admin.members"]]);
  });
});
