import { describe, expect, it } from "vitest";
import { maskJiraPat, parseJiraPat } from "./jira-pat.ts";

describe("parseJiraPat (089 D-1, AC-18)", () => {
  it("nhận 8–512 ký tự 0x21–0x7E sau khi bỏ khoảng trắng đầu/cuối", () => {
    expect(parseJiraPat("12345678")).toEqual({ ok: true, token: "12345678" });
    expect(parseJiraPat("  \tabcDEF!~09\n ")).toEqual({ ok: true, token: "abcDEF!~09" });
    const max = "x".repeat(512);
    expect(parseJiraPat(max)).toEqual({ ok: true, token: max });
    const all = Array.from({ length: 0x7e - 0x21 + 1 }, (_, i) => String.fromCharCode(0x21 + i)).join("");
    expect(parseJiraPat(all)).toEqual({ ok: true, token: all });
  });

  it.each([
    ["rỗng", ""],
    ["chỉ khoảng trắng", "   \t "],
    ["khoảng trắng ở giữa", "abc def ghi"],
    ["tab ở giữa", "abcd\tefgh"],
    ["ký tự điều khiển", "abcd\u0000efgh"],
    ["DEL", "abcd\u007fefgh"],
    ["ngoài ASCII", "abcdéfgh"],
    ["7 ký tự", "1234567"],
    ["513 ký tự", "x".repeat(513)],
  ])("từ chối %s", (_name, raw) => {
    expect(parseJiraPat(raw)).toEqual({ ok: false });
  });
});

describe("maskJiraPat (089 D-1, AC-18)", () => {
  it("… + 4 ký tự cuối khi ≥ 16 ký tự", () => {
    expect(maskJiraPat(parseOk("e2e-pat-mai-0123456789abcdefWXYZ"))).toBe("…WXYZ");
    expect(maskJiraPat(parseOk("0123456789abWXYZ"))).toBe("…WXYZ");
  });
  it("chỉ … khi ngắn hơn 16 ký tự", () => {
    expect(maskJiraPat(parseOk("0123456789aWXYZ"))).toBe("…");
    expect(maskJiraPat(parseOk("12345678"))).toBe("…");
  });
});

function parseOk(raw: string) {
  const p = parseJiraPat(raw);
  if (!p.ok) throw new Error("parse");
  return p.token;
}
