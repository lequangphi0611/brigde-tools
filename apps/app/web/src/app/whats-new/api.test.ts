import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchWhatsNew, parseWhatsNew, putWhatsNewSeen } from "./api.ts";

const VALID = {
  batches: [
    { id: "2026-12-20-b", date: "2026-12-20", entries: [{ tool: "app", audience: "everyone", kind: "feature", text: "Một câu đủ dài." }] },
    { id: "2026-12-10-a", date: "2026-12-10", entries: [] },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("parseWhatsNew (AC-14 kiểm hình)", () => {
  it("thân hợp lệ của 125 qua, giữ thứ tự", () => {
    expect(parseWhatsNew(VALID)).toEqual(VALID.batches);
    expect(parseWhatsNew({ batches: [] })).toEqual([]);
  });

  it("sai hình → ném", () => {
    expect(() => parseWhatsNew({})).toThrow();
    expect(() => parseWhatsNew(null)).toThrow();
    expect(() => parseWhatsNew({ batches: "x" })).toThrow();
    expect(() => parseWhatsNew({ batches: [1] })).toThrow();
    expect(() => parseWhatsNew({ batches: [{ id: "a", date: "2026-12-20" }] })).toThrow();
    expect(() => parseWhatsNew({ batches: [{ id: 1, date: "2026-12-20", entries: [] }] })).toThrow();
    const noText = { batches: [{ id: "a", date: "2026-12-20", entries: [{ tool: "app", audience: "everyone", kind: "feature" }] }] };
    expect(() => parseWhatsNew(noText)).toThrow();
    const badTool = { batches: [{ id: "a", date: "2026-12-20", entries: [{ tool: 3, audience: "everyone", kind: "feature", text: "x" }] }] };
    expect(() => parseWhatsNew(badTool)).toThrow();
  });
});

describe("fetchWhatsNew (AC-9 unit)", () => {
  const respond = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

  it("200 hợp lệ → danh sách đợt; GET /api/whats-new", async () => {
    const fetchMock = respond(200, VALID);
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchWhatsNew()).resolves.toEqual(VALID.batches);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls as unknown as Array<[string]>)[0]![0]).toBe("/api/whats-new");
  });

  it("500, 404, 200 sai hình, lỗi mạng → ném", async () => {
    vi.stubGlobal("fetch", respond(500, { error: "x" }));
    await expect(fetchWhatsNew()).rejects.toThrow();
    vi.stubGlobal("fetch", respond(404, { error: "x" }));
    await expect(fetchWhatsNew()).rejects.toThrow();
    for (const body of [{}, { batches: {} }, { batches: [{ id: "a", date: "2026-12-20", entries: [{ tool: "app", audience: "everyone", kind: "feature" }] }] }]) {
      vi.stubGlobal("fetch", respond(200, body));
      await expect(fetchWhatsNew()).rejects.toThrow();
    }
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network"))));
    await expect(fetchWhatsNew()).rejects.toThrow();
  });

  it("không trả lời trong 10 giây → ném và huỷ request", async () => {
    vi.useFakeTimers();
    let seen: AbortSignal | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) => {
        seen = init?.signal ?? undefined;
        return new Promise<Response>(() => undefined);
      }),
    );
    const result = fetchWhatsNew();
    const settled = expect(result).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(10_000);
    await settled;
    expect(seen?.aborted).toBe(true);
  });
});

describe("putWhatsNewSeen (D-4)", () => {
  it("một PUT cho ≤ 50 id: JSON, đúng thân", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await putWhatsNewSeen(["2026-12-21-b", "2026-12-20-a"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/whats-new/seen");
    expect(init.method).toBe("PUT");
    expect((init.headers as Record<string, string>)["content-type"]).toBe("application/json");
    expect(JSON.parse(init.body as string)).toEqual({ batchIds: ["2026-12-21-b", "2026-12-20-a"] });
  });

  it("> 50 id → nhiều PUT ≤ 50, giữ thứ tự", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const ids = Array.from({ length: 120 }, (_, i) => `2026-12-01-${String(i).padStart(3, "0")}`);
    await putWhatsNewSeen(ids);
    const bodies = (fetchMock.mock.calls as unknown as Array<[string, RequestInit]>).map(([, init]) => JSON.parse(init.body as string).batchIds as string[]);
    expect(bodies.map((b) => b.length)).toEqual([50, 50, 20]);
    expect(bodies.flat()).toEqual(ids);
  });

  it("lỗi mạng / 5xx → không ném, không thử lại", async () => {
    const fetchMock = vi.fn(async () => Promise.reject(new TypeError("network")));
    vi.stubGlobal("fetch", fetchMock);
    await expect(putWhatsNewSeen(["2026-12-20-a"])).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    await expect(putWhatsNewSeen(["2026-12-20-a"])).resolves.toBeUndefined();
  });
});
