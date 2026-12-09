import { describe, expect, it } from "vitest";
import { isSessionExpired, sessionExpiresAt, viewerIdOf } from "./session.ts";

describe("029 AC-5 phần thuần của phiên", () => {
  it("hạn tuyệt đối 30 ngày", () => {
    expect(sessionExpiresAt("2026-12-01T03:00:00.000Z")).toBe("2026-12-31T03:00:00.000Z");
  });

  it("hết hạn khi now >= expiresAt", () => {
    const exp = "2026-12-31T03:00:00.000Z";
    expect(isSessionExpired(exp, "2026-12-31T02:59:59.000Z")).toBe(false);
    expect(isSessionExpired(exp, "2026-12-31T03:00:00.000Z")).toBe(true);
  });

  it("người xem user:<id>, không trùng local", () => {
    expect(viewerIdOf(1)).toBe("user:1");
    expect(viewerIdOf(1)).not.toBe("local");
  });
});
