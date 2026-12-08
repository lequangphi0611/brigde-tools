import { describe, expect, it } from "vitest";
import { checkPasswordPolicy } from "./password-policy.ts";

describe("029 AC-2 checkPasswordPolicy", () => {
  it("độ dài 10–128", () => {
    expect(checkPasswordPolicy("a".repeat(9), "u")).toEqual({ ok: false, error: "password_too_short" });
    expect(checkPasswordPolicy("a".repeat(10), "u").ok).toBe(true);
    expect(checkPasswordPolicy("a".repeat(128), "u").ok).toBe(true);
    expect(checkPasswordPolicy("a".repeat(129), "u")).toEqual({ ok: false, error: "password_too_long" });
  });

  it("đếm theo code point sau NFC", () => {
    const decomposed = "é";
    expect(checkPasswordPolicy(decomposed.repeat(9) + "x", "u").ok).toBe(true); // 10 ký tự sau NFC
    expect(checkPasswordPolicy(decomposed.repeat(9), "u")).toEqual({ ok: false, error: "password_too_short" });
    expect(checkPasswordPolicy("😀".repeat(10), "u").ok).toBe(true);
  });

  it("trả mật khẩu đã chuẩn hoá NFC", () => {
    expect(checkPasswordPolicy("é".repeat(10), "u")).toEqual({ ok: true, password: "é".repeat(10) });
  });

  it("khác username (không phân biệt hoa thường)", () => {
    expect(checkPasswordPolicy("Octo-Cat-12", "octo-cat-12")).toEqual({ ok: false, error: "password_same_as_username" });
  });

  it("giữ khoảng trắng đầu cuối", () => {
    expect(checkPasswordPolicy("  abcdefgh  ", "u")).toEqual({ ok: true, password: "  abcdefgh  " });
    expect(checkPasswordPolicy("  abcdefg  ", "u").ok).toBe(true); // 11 ký tự tính cả khoảng trắng
    expect(checkPasswordPolicy("         ", "u")).toEqual({ ok: false, error: "password_too_short" });
  });
});
