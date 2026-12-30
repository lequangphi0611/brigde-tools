import { describe, expect, it, vi } from "vitest";
import { accessLostReason, installSessionExpiryInterceptor, onAccessLost, onSessionLost, sessionLostReason } from "./session-expiry.ts";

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

describe("030 AC-13 accessLostReason", () => {
  it("060 403 password_change_required cũng tính", () => {
    expect(accessLostReason(403, { error: "password_change_required" })).toBe("password_change_required");
  });
  it("403 forbidden → forbidden; thân khác, 401, 404 → null", () => {
    expect(accessLostReason(403, { error: "forbidden" })).toBe("forbidden");
    expect(accessLostReason(403, { error: "forbidden_host" })).toBeNull();
    expect(accessLostReason(403, null)).toBeNull();
    expect(accessLostReason(401, { error: "forbidden" })).toBeNull();
    expect(accessLostReason(404, { error: "forbidden" })).toBeNull();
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

  it("không gọi khi /api/usage nhận 401 (220: tín hiệu nền hỏng thì im lặng)", async () => {
    cb.mockClear();
    stub.mockResolvedValueOnce(json(401, { error: "unauthenticated" }));
    await fetch("/api/usage", { method: "POST" });
    expect(cb).not.toHaveBeenCalled();
  });

  it("không gọi khi /api/client-errors nhận 401 (221)", async () => {
    cb.mockClear();
    stub.mockResolvedValueOnce(json(401, { error: "unauthenticated" }));
    await fetch("/api/client-errors", { method: "POST" });
    expect(cb).not.toHaveBeenCalled();
  });

  it("403 forbidden từ /api/* gọi callback quyền, thân vẫn đọc được; 403 khác hoặc URL ngoài thì không", async () => {
    const access = vi.fn();
    onAccessLost(access);
    stub.mockResolvedValueOnce(json(403, { error: "forbidden" }));
    const res = await fetch("/api/issues");
    expect(access).toHaveBeenCalledTimes(1);
    expect(await res.json()).toEqual({ error: "forbidden" });
    stub.mockResolvedValueOnce(json(403, { error: "forbidden_host" }));
    await fetch("/api/issues");
    stub.mockResolvedValueOnce(json(403, { error: "forbidden" }));
    await fetch("/other");
    expect(access).toHaveBeenCalledTimes(1);
  });
});
