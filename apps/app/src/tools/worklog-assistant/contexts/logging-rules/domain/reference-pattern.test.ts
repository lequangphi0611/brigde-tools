import { describe, expect, it } from "vitest";
import { MAX_REFERENCE_PATTERN_LENGTH, NAME_PLACEHOLDER, NUMBER_PLACEHOLDER, parseReferencePattern } from "./reference-pattern.ts";

const ok = (raw: string) => {
  const r = parseReferencePattern(raw);
  if (!r.ok) throw new Error(`mong hợp lệ: ${raw} → ${r.error}`);
  return r.pattern as string;
};
const err = (raw: string) => {
  const r = parseReferencePattern(raw);
  return r.ok ? `ok:${r.pattern}` : r.error;
};

describe("093 parseReferencePattern (D-3, AC-10)", () => {
  it("chỗ trống dạng chuẩn là NFC", () => {
    expect(NUMBER_PLACEHOLDER).toBe("{số}".normalize("NFC"));
    expect(NAME_PLACEHOLDER).toBe("{tên}".normalize("NFC"));
  });

  it("nhận {số}, {tên}, bí danh {so}, {ten} và trả dạng chuẩn", () => {
    expect(ok("ABC-{số}")).toBe("ABC-{số}");
    expect(ok("ABC-{so}")).toBe("ABC-{số}");
    expect(ok("sao-mai/{ten}#{so}")).toBe("sao-mai/{tên}#{số}");
    expect(ok("https://ghes.e2e.test/sao-mai/{ten}/issues/{so}")).toBe("https://ghes.e2e.test/sao-mai/{tên}/issues/{số}");
    expect(ok("org/{tên}#{số}")).toBe("org/{tên}#{số}");
  });

  it("dạng NFD được chuẩn hoá NFC; trim hai đầu", () => {
    expect(ok("  X-{số}  ".normalize("NFD"))).toBe("X-{số}");
    expect(ok("\tX-{tên}\n")).toBe("X-{tên}");
  });

  it("ký tự . ? * ( ) [ ] + ^ $ | \\ là ký tự thường (không phải regex)", () => {
    expect(ok("https://ghes.e2e.test/a.b/{tên}/issues/{số}?x=(1)*")).toBe("https://ghes.e2e.test/a.b/{tên}/issues/{số}?x=(1)*");
    expect(ok("[a]+{số}^$|\\.")).toBe("[a]+{số}^$|\\.");
  });

  it("các lỗi của AC-5", () => {
    expect(err("CORE-123")).toBe("pattern_no_placeholder");
    expect(err("CORE-{số} x")).toBe("pattern_whitespace");
    expect(err("CORE-{id}")).toBe("pattern_unknown_placeholder");
    expect(err("CORE-{số")).toBe("pattern_unknown_placeholder");
    expect(err("{tên}{số}")).toBe("pattern_adjacent_placeholders");
    expect(err("{số}")).toBe("pattern_no_literal");
  });

  it("ngoặc lẻ, chỗ trống lạ, tên sai hoa thường → pattern_unknown_placeholder", () => {
    for (const raw of ["X}-{số}", "X-{số}}", "X-{{số}", "X-{}", "X-{SỐ}", "X-{So}", "X-{số}{", "X-{tên", "a}b"]) expect(err(raw), raw).toBe("pattern_unknown_placeholder");
  });

  it("thứ tự mã: whitespace trước unknown_placeholder trước no_placeholder trước adjacent trước no_literal", () => {
    expect(err("{id} x")).toBe("pattern_whitespace");
    expect(err("{số}{id}")).toBe("pattern_unknown_placeholder");
    expect(err("abc}")).toBe("pattern_unknown_placeholder");
    expect(err("{số}{tên}")).toBe("pattern_adjacent_placeholders");
    expect(err("{so}{ten}")).toBe("pattern_adjacent_placeholders");
    expect(err("X-{số}{tên}")).toBe("pattern_adjacent_placeholders");
    expect(err("{tên}")).toBe("pattern_no_literal");
  });

  it("hai chỗ trống có ký tự cố định ở giữa thì hợp lệ", () => {
    expect(ok("{tên}#{số}")).toBe("{tên}#{số}");
    expect(ok("{số}-")).toBe("{số}-");
  });

  it("rỗng → required; dài 300/301 → hợp lệ / too_long; ký tự điều khiển → invalid_text", () => {
    expect(err("")).toBe("required");
    expect(err("   ")).toBe("required");
    const at300 = `X-{số}${"a".repeat(MAX_REFERENCE_PATTERN_LENGTH - 6)}`;
    expect([...at300].length).toBe(300);
    expect(err(at300)).toBe(`ok:${at300}`);
    expect(err(`${at300}a`)).toBe("too_long");
    expect(err("X-{số}\u0007")).toBe("invalid_text");
    expect(err("X-\u007F{số}")).toBe("invalid_text");
  });

  it("khoảng trắng Unicode (NBSP) cũng là khoảng trắng", () => {
    expect(err("X-{số} y")).toBe("pattern_whitespace");
  });
});
