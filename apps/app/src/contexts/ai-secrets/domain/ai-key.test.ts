import { describe, expect, it } from "vitest";
import { maskAiToken, parseAiKeyModel, parseAiToken, userAiKeyOwner, userIdOfViewer } from "./ai-key.ts";
import { credentialDecision } from "./secret-state.ts";

describe("067 AC-4/AC-5 token", () => {
  it("hợp lệ: bỏ khoảng trắng đầu/cuối", () => {
    expect(parseAiToken("  sk-test-0123456789abcdefWXYZ \n")).toEqual({ ok: true, token: "sk-test-0123456789abcdefWXYZ" });
  });
  it.each([
    ["ngắn", "short"],
    ["7 ký tự", "1234567"],
    ["khoảng trắng giữa", "sk-abc def0123456789"],
    ["CR/LF", "sk-abc\r\nX-Evil: 1"],
    ["toàn chiều rộng", "sk-ｋｅｙ0123456789"],
    ["tiếng Việt", "sk-khoá-0123456789"],
    ["513 ký tự", "a".repeat(513)],
    ["rỗng", ""],
  ])("từ chối: %s", (_n, v) => {
    expect(parseAiToken(v)).toEqual({ ok: false });
  });
  it("biên 8 và 512 ký tự hợp lệ", () => {
    expect(parseAiToken("a".repeat(8)).ok).toBe(true);
    expect(parseAiToken("a".repeat(512)).ok).toBe(true);
  });
});

describe("067 AC-4 maskAiToken", () => {
  it("sk- + … + 4 ký tự cuối khi ≥ 16", () => {
    expect(maskAiToken("sk-test-0123456789abcdefWXYZ")).toBe("sk-…WXYZ");
    expect(maskAiToken("abcdefghijklmnopWXYZ")).toBe("…WXYZ");
  });
  it("ngắn hơn 16: không hiện đuôi", () => {
    expect(maskAiToken("sk-12345678")).toBe("sk-…");
    expect(maskAiToken("abcdefghijklmno")).toBe("…");
  });
  it("đúng 16 ký tự hiện đuôi", () => {
    expect(maskAiToken("sk-1234567890ABC")).toBe("sk-…0ABC");
  });
});

describe("067 AC-6 model", () => {
  it.each(["corp/Fast-Alias@2", "claude-sonnet-4-5", "gpt:4.1", "mô-hình-ß"])("hợp lệ: %s", (m) => {
    expect(parseAiKeyModel(` ${m} `)).toEqual({ ok: true, model: m });
  });
  it.each([["rỗng", ""], ["khoảng trắng", "   "], ["201 ký tự", "a".repeat(201)], ["NUL", "a\u0000b"], ["DEL", "a\u007fb"], ["C1", "a\u0085b"], ["xuống dòng", "a\nb"]])("từ chối: %s", (_n, m) => {
    expect(parseAiKeyModel(m)).toEqual({ ok: false });
  });
  it("200 code point (kể cả ngoài BMP) hợp lệ", () => {
    expect(parseAiKeyModel("😀".repeat(200)).ok).toBe(true);
    expect(parseAiKeyModel("😀".repeat(201)).ok).toBe(false);
  });
});

describe("067 D-5 credentialDecision", () => {
  it("ưu tiên lý do của key, rồi base URL", () => {
    expect(credentialDecision("not_set", "not_set")).toBe("key_not_set");
    expect(credentialDecision("set", "needs_reentry")).toBe("key_needs_reentry");
    expect(credentialDecision("needs_reentry", "needs_reentry")).toBe("key_needs_reentry");
    expect(credentialDecision("not_set", "set")).toBe("base_url_not_set");
    expect(credentialDecision("needs_reentry", "set")).toBe("base_url_needs_reentry");
    expect(credentialDecision("set", "set")).toBeNull();
  });
});

describe("073 AC-14 chủ key của người dùng", () => {
  it("userAiKeyOwner(7) = user:7", () => {
    expect(userAiKeyOwner(7)).toBe("user:7");
    expect(userAiKeyOwner(12345)).toBe("user:12345");
  });
  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])("userAiKeyOwner(%s) ném (lỗi lập trình)", (id) => {
    expect(() => userAiKeyOwner(id)).toThrow();
  });
  it("userIdOfViewer nhận đúng user:<id>", () => {
    expect(userIdOfViewer("user:7")).toBe(7);
    expect(userIdOfViewer("user:120")).toBe(120);
  });
  it.each(["app", "local", "user:0", "user:07", " user:7", "user:7 ", "user:7x", "user:", "user:-7", "User:7", "user:9007199254740993", ""])("userIdOfViewer(%j) = null", (v) => {
    expect(userIdOfViewer(v)).toBeNull();
  });
});
