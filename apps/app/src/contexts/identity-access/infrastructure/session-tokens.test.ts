import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CryptoSessionTokens } from "./session-tokens.ts";

describe("029 CryptoSessionTokens", () => {
  const tokens = new CryptoSessionTokens();

  it("token 32 byte base64url (43 ký tự), duy nhất; tokenHash = sha256 hex", () => {
    const a = tokens.generate();
    const b = tokens.generate();
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(a.token, "base64url")).toHaveLength(32);
    expect(a.token).not.toBe(b.token);
    expect(a.tokenHash).toBe(createHash("sha256").update(a.token).digest("hex"));
    expect(a.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(tokens.hash(a.token)).toBe(a.tokenHash);
  });
});
