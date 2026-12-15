import { describe, expect, it } from "vitest";
import { DEFAULT_RULE_SET_NAME, MAX_RULE_SETS, parseRuleSetName, ruleSetNameKey, ruleSetNameTaken } from "./rule-set-name.ts";

describe("094 parseRuleSetName (D-3, AC-8)", () => {
  it("NFC + trim", () => {
    expect(parseRuleSetName("  Dự án ngoài giờ  ")).toEqual({ ok: true, name: "Dự án ngoài giờ" });
    expect(parseRuleSetName("Họp")).toEqual({ ok: true, name: "Họp" });
  });

  it("rỗng → required; ký tự điều khiển → invalid_text (trước required, too_long); 100 / 101 code point → hợp lệ / too_long", () => {
    expect(parseRuleSetName("")).toEqual({ ok: false, code: "required" });
    expect(parseRuleSetName("  \t ")).toEqual({ ok: false, code: "required" });
    expect(parseRuleSetName("Sao\u0007Mai")).toEqual({ ok: false, code: "invalid_text" });
    expect(parseRuleSetName("a\nb")).toEqual({ ok: false, code: "invalid_text" });
    expect(parseRuleSetName(`${"a".repeat(200)}\u007F`)).toEqual({ ok: false, code: "invalid_text" });
    expect(parseRuleSetName("a".repeat(100))).toEqual({ ok: true, name: "a".repeat(100) });
    expect(parseRuleSetName("a".repeat(101))).toEqual({ ok: false, code: "too_long" });
    expect(parseRuleSetName("😀".repeat(100))).toMatchObject({ ok: true });
    expect(parseRuleSetName("😀".repeat(101))).toEqual({ ok: false, code: "too_long" });
  });

  it("so trùng theo NFC + chữ thường: dạng NFD và NFC của cùng tên là trùng; khác hoa thường là trùng; tên khác không trùng", () => {
    expect(ruleSetNameKey("Bộ rule 1")).toBe(ruleSetNameKey("bộ RULE 1"));
    expect(ruleSetNameKey("Họp")).toBe(ruleSetNameKey("Họp"));
    const live = [{ name: "Bộ rule 1" }, { name: "Dự án ngoài giờ" }];
    expect(ruleSetNameTaken("bộ rule 1", live)).toBe(true);
    expect(ruleSetNameTaken("Dự án ngoài giờ".normalize("NFD"), live)).toBe(true);
    expect(ruleSetNameTaken("Bộ rule 2", live)).toBe(false);
    expect(ruleSetNameTaken("Bộ rule 1", [])).toBe(false);
  });

  it("hằng số: tối đa 10 bộ, tên mặc định Bộ rule 1", () => {
    expect([MAX_RULE_SETS, DEFAULT_RULE_SET_NAME]).toEqual([10, "Bộ rule 1"]);
  });
});
