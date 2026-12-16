import { describe, expect, it } from "vitest";
import { maskAiToken, parseAiKeyModel, parseAiToken, userAiKeyOwner, userIdOfViewer } from "./ai-key.ts";
import { aiKeyInUseOf, credentialDecision, sharedKeyChoice, userAiKeyDecision, type SecretState } from "./secret-state.ts";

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

describe("114 AC-9 luật key chung (sharedKeyChoice, bảng D-1)", () => {
  it.each<[SecretState, SecretState, ReturnType<typeof sharedKeyChoice>]>([
    ["set", "not_set", { use: "user" }],
    ["set", "set", { use: "user" }],
    ["set", "needs_reentry", { use: "user" }],
    ["needs_reentry", "not_set", { blocked: "key_needs_reentry" }],
    ["needs_reentry", "set", { blocked: "key_needs_reentry" }],
    ["needs_reentry", "needs_reentry", { blocked: "key_needs_reentry" }],
    ["not_set", "set", { use: "app" }],
    ["not_set", "not_set", { blocked: "key_not_set" }],
    ["not_set", "needs_reentry", { blocked: "key_not_set" }],
  ])("key riêng %s × key app %s", (user, app, expected) => {
    expect(sharedKeyChoice(user, app, true)).toEqual(expected);
  });
});

describe("115 AC-8 luật key chung có phạm vi (sharedKeyChoice, bảng D-2)", () => {
  const states: readonly SecretState[] = ["not_set", "set", "needs_reentry"];
  it.each<[SecretState, SecretState, boolean, ReturnType<typeof sharedKeyChoice>]>([
    ["set", "not_set", true, { use: "user" }],
    ["set", "set", true, { use: "user" }],
    ["set", "needs_reentry", true, { use: "user" }],
    ["set", "not_set", false, { use: "user" }],
    ["set", "set", false, { use: "user" }],
    ["set", "needs_reentry", false, { use: "user" }],
    ["needs_reentry", "not_set", true, { blocked: "key_needs_reentry" }],
    ["needs_reentry", "set", true, { blocked: "key_needs_reentry" }],
    ["needs_reentry", "needs_reentry", true, { blocked: "key_needs_reentry" }],
    ["needs_reentry", "not_set", false, { blocked: "key_needs_reentry" }],
    ["needs_reentry", "set", false, { blocked: "key_needs_reentry" }],
    ["needs_reentry", "needs_reentry", false, { blocked: "key_needs_reentry" }],
    ["not_set", "not_set", false, { blocked: "shared_key_off" }],
    ["not_set", "set", false, { blocked: "shared_key_off" }],
    ["not_set", "needs_reentry", false, { blocked: "shared_key_off" }],
    ["not_set", "set", true, { use: "app" }],
    ["not_set", "not_set", true, { blocked: "key_not_set" }],
    ["not_set", "needs_reentry", true, { blocked: "key_not_set" }],
  ])("key riêng %s × key app %s × tính năng bật=%s", (user, app, shared, expected) => {
    expect(sharedKeyChoice(user, app, shared)).toEqual(expected);
  });
  it("tính năng bật: trùng luật 114 ở cả 9 cặp (aiKeyInUseOf giữ nghĩa theo key)", () => {
    for (const base of states)
      for (const user of states)
        for (const app of states) expect(userAiKeyDecision(base, user, app, true)).toEqual(aiKeyInUseOf(base, user, app));
  });
  it("lý do key (kể cả shared_key_off) thắng lý do base URL", () => {
    for (const base of states)
      for (const app of states) {
        expect(userAiKeyDecision(base, "not_set", app, false)).toEqual({ source: "none", reason: "shared_key_off" });
        expect(userAiKeyDecision(base, "needs_reentry", app, false)).toEqual({ source: "none", reason: "key_needs_reentry" });
      }
    expect(userAiKeyDecision("not_set", "set", "set", false)).toEqual({ source: "none", reason: "base_url_not_set" });
    expect(userAiKeyDecision("needs_reentry", "set", "not_set", false)).toEqual({ source: "none", reason: "base_url_needs_reentry" });
    expect(userAiKeyDecision("set", "set", "not_set", false)).toEqual({ source: "user" });
  });
});

describe("114 AC-9 key đang dùng (aiKeyInUseOf: luật key chung rồi base URL)", () => {
  it("key đã chọn: base URL set → nguồn key; not_set / needs_reentry → lý do base URL", () => {
    expect(aiKeyInUseOf("set", "set", "set")).toEqual({ source: "user" });
    expect(aiKeyInUseOf("set", "not_set", "set")).toEqual({ source: "app" });
    expect(aiKeyInUseOf("not_set", "set", "not_set")).toEqual({ source: "none", reason: "base_url_not_set" });
    expect(aiKeyInUseOf("not_set", "not_set", "set")).toEqual({ source: "none", reason: "base_url_not_set" });
    expect(aiKeyInUseOf("needs_reentry", "set", "set")).toEqual({ source: "none", reason: "base_url_needs_reentry" });
    expect(aiKeyInUseOf("needs_reentry", "not_set", "set")).toEqual({ source: "none", reason: "base_url_needs_reentry" });
  });
  it("key bị chặn: lý do key thắng lý do base URL", () => {
    for (const base of ["not_set", "set", "needs_reentry"] as const) {
      expect(aiKeyInUseOf(base, "needs_reentry", "set")).toEqual({ source: "none", reason: "key_needs_reentry" });
      expect(aiKeyInUseOf(base, "not_set", "not_set")).toEqual({ source: "none", reason: "key_not_set" });
      expect(aiKeyInUseOf(base, "not_set", "needs_reentry")).toEqual({ source: "none", reason: "key_not_set" });
    }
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
