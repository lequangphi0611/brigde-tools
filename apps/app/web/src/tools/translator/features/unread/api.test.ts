import { afterEach, describe, expect, it, vi } from "vitest";
import { putMarkAllRead, putMarkRead, putMarkUnread } from "./api.ts";

type Call = { readonly url: string; readonly method: string | undefined; readonly contentType: string | null; readonly body: unknown };

function stubFetch(status = 200): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method, contentType: new Headers(init?.headers).get("content-type"), body: JSON.parse(String(init?.body)) });
      return new Response("{}", { status, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("103 AC-9 lệnh đọc/chưa đọc gửi PUT mức self (D-4)", () => {
  it("đánh dấu đã đọc: PUT /api/issues/:id/read { upTo }, id mã hoá", async () => {
    const calls = stubFetch();
    await putMarkRead("I_Y", "2026-12-01T03:01:00.000Z");
    await putMarkRead("I/x y", null);
    expect(calls).toEqual([
      { url: "/api/issues/I_Y/read", method: "PUT", contentType: "application/json", body: { upTo: "2026-12-01T03:01:00.000Z" } },
      { url: "/api/issues/I%2Fx%20y/read", method: "PUT", contentType: "application/json", body: { upTo: null } },
    ]);
  });

  it("đánh dấu chưa đọc: PUT /api/issues/:id/unread {}", async () => {
    const calls = stubFetch();
    await putMarkUnread("I_Y");
    expect(calls).toEqual([{ url: "/api/issues/I_Y/unread", method: "PUT", contentType: "application/json", body: {} }]);
  });

  it("đánh dấu tất cả: PUT /api/unread/mark-all-read { upTo }", async () => {
    const calls = stubFetch();
    await putMarkAllRead("2026-12-01T03:05:00.000Z");
    expect(calls).toEqual([{ url: "/api/unread/mark-all-read", method: "PUT", contentType: "application/json", body: { upTo: "2026-12-01T03:05:00.000Z" } }]);
  });

  it("response không 2xx → lỗi (mutation báo lỗi)", async () => {
    stubFetch(404);
    await expect(putMarkRead("I_A", null)).rejects.toThrow();
  });
});
