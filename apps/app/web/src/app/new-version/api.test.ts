import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchServerVersion, serverVersionQueryKey } from "./api.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const respond = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

describe("fetchServerVersion (D-1)", () => {
  it("200 hợp lệ → build.version; GET /api/health", async () => {
    const fetchMock = respond(200, { ok: true, app: "bridge-tools", build: { version: "20261222-100000", commit: null } });
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchServerVersion()).resolves.toBe("20261222-100000");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit | undefined];
    expect(url).toBe("/api/health");
    expect(init?.method ?? "GET").toBe("GET");
  });

  it("500, 404, 200 sai hình, lỗi mạng → ném (lần kiểm hỏng)", async () => {
    vi.stubGlobal("fetch", respond(500, { error: "x" }));
    await expect(fetchServerVersion()).rejects.toThrow();
    vi.stubGlobal("fetch", respond(404, { error: "x" }));
    await expect(fetchServerVersion()).rejects.toThrow();
    for (const body of [{}, { ok: true, build: null }, { ok: true, build: { version: 1 } }, { ok: true, build: { version: "" } }]) {
      vi.stubGlobal("fetch", respond(200, body));
      await expect(fetchServerVersion()).rejects.toThrow();
    }
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network"))));
    await expect(fetchServerVersion()).rejects.toThrow();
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
    const settled = expect(fetchServerVersion()).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(10_000);
    await settled;
    expect(seen?.aborted).toBe(true);
  });

  it("khoá query bắt đầu bằng app (D-4)", () => {
    expect(serverVersionQueryKey).toEqual(["app", "server-version"]);
  });
});
