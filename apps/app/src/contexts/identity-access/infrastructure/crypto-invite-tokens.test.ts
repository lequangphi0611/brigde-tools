import { describe, expect, it } from "vitest";
import { CryptoInviteTokens } from "./crypto-invite-tokens.ts";

describe("058 CryptoInviteTokens", () => {
  it("43 ký tự base64url, khác nhau mỗi lần", () => {
    const t = new CryptoInviteTokens();
    const a = t.generate();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(t.generate()).not.toBe(a);
  });
});
