import { describe, expect, it, vi } from "vitest";
import { postTranslateNow } from "./api.ts";

/** `fetch` giả trả `status` + thân JSON (chuỗi thô khi `raw`). */
async function withFetch<T>(status: number, body: unknown, run: () => Promise<T>, raw = false): Promise<T> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(raw ? String(body) : JSON.stringify(body), { status })));
  try {
    return await run();
  } finally {
    vi.unstubAllGlobals();
  }
}

describe("116 postTranslateNow phân biệt 409 ai_unavailable với lỗi khác", () => {
  it("200 → queued", async () => {
    expect(await withFetch(200, { queued: 3 }, () => postTranslateNow("I_Y"))).toEqual({ kind: "queued", queued: 3 });
  });
  it("409 ai_unavailable với lý do đã biết → ai_unavailable (không ném)", async () => {
    for (const reason of ["key_not_set", "key_needs_reentry", "shared_key_off", "base_url_not_set", "base_url_needs_reentry"]) {
      expect(await withFetch(409, { error: "ai_unavailable", reason }, () => postTranslateNow("I_Y"))).toEqual({ kind: "ai_unavailable", reason });
    }
  });
  it("409 lý do lạ, 409 khác hình, 409 thân hỏng, 403, 500 → ném (lỗi mạng/5xx: translate-now-error)", async () => {
    await expect(withFetch(409, { error: "ai_unavailable", reason: "cli_mode" }, () => postTranslateNow("I_Y"))).rejects.toThrow();
    await expect(withFetch(409, { error: "other" }, () => postTranslateNow("I_Y"))).rejects.toThrow();
    await expect(withFetch(409, "{", () => postTranslateNow("I_Y"), true)).rejects.toThrow();
    await expect(withFetch(403, { error: "forbidden" }, () => postTranslateNow("I_Y"))).rejects.toThrow();
    await expect(withFetch(500, {}, () => postTranslateNow("I_Y"))).rejects.toThrow();
  });
});
