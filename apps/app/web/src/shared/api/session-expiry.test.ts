import { describe, expect, it } from "vitest";
import { sessionLostReason } from "./session-expiry.ts";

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
