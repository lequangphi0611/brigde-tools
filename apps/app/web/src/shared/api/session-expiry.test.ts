import { describe, expect, it, vi } from "vitest";
import { installSessionExpiryInterceptor, onSessionLost, sessionLostReason } from "./session-expiry.ts";

describe("sessionLostReason", () => {
  it("401 unauthenticated / setup_required là mất phiên", () => {
    expect(sessionLostReason(401, { error: "unauthenticated" })).toBe("unauthenticated");
    expect(sessionLostReason(401, { error: "setup_required" })).toBe("setup_required");
  });
  it("401 khác (đăng nhập sai) hoặc status khác không phải mất phiên", () => {
    expect(sessionLostReason(401, { error: "invalid_credentials" })).toBeNull();
    expect(sessionLostReason(409, { error: "setup_required" })).toBeNull();
    expect(sessionLostReason(401, null)).toBeNull();
    expect(sessionLostReason(401, "x")).toBeNull();
  });
});

describe("installSessionExpiryInterceptor", () => {
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const stub = vi.fn<typeof fetch>();
  const cb = vi.fn();
  globalThis.fetch = stub;
  installSessionExpiryInterceptor();
  onSessionLost(cb);

  it("gọi callback khi 401 unauthenticated, body vẫn đọc được", async () => {
    cb.mockClear();
    stub.mockResolvedValueOnce(json(401, { error: "unauthenticated" }));
    const res = await fetch("/api/issues");
    expect(cb).toHaveBeenCalledWith("unauthenticated");
    expect(await res.json()).toEqual({ error: "unauthenticated" });
  });

  it("không gọi khi invalid_credentials, URL ngoài /api/, origin khác, hoặc DELETE /api/session", async () => {
    cb.mockClear();
    stub.mockResolvedValueOnce(json(401, { error: "invalid_credentials" }));
    await fetch("/api/session", { method: "POST" });
    stub.mockResolvedValueOnce(json(401, { error: "unauthenticated" }));
    await fetch("/other");
    stub.mockResolvedValueOnce(json(401, { error: "unauthenticated" }));
    await fetch("https://evil.example/api/issues");
    stub.mockResolvedValueOnce(json(401, { error: "unauthenticated" }));
    await fetch("/api/session", { method: "DELETE" });
    expect(cb).not.toHaveBeenCalled();
  });
});
