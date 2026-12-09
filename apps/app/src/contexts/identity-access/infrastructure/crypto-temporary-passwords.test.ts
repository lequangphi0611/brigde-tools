import { describe, expect, it } from "vitest";
import { checkPasswordPolicy } from "../domain/password-policy.ts";
import { CryptoTemporaryPasswords } from "./crypto-temporary-passwords.ts";

describe("060 AC-1 CryptoTemporaryPasswords", () => {
  it("1000 mật khẩu: đúng dạng, qua chính sách, không trùng", () => {
    const gen = new CryptoTemporaryPasswords();
    const all = Array.from({ length: 1000 }, () => gen.generate());
    for (const p of all) {
      expect(p).toMatch(/^[a-hjkmnp-z2-9]{4}(-[a-hjkmnp-z2-9]{4}){3}$/);
      expect(checkPasswordPolicy(p, "octo-cat").ok).toBe(true);
    }
    expect(new Set(all).size).toBe(1000);
  });
});
