import { describe, expect, it } from "vitest";
import { issueParam, normalizeSearchText, searchTextParam, SEARCH_MAX_LENGTH } from "./search-param.ts";

describe("searchTextParam", () => {
  it("nhận chuỗi, số (?q=12) và đổi về chuỗi", () => {
    expect(searchTextParam.parse("ログイン")).toBe("ログイン");
    expect(searchTextParam.parse(12)).toBe("12");
    expect(searchTextParam.parse("#12")).toBe("#12");
  });
  it("vắng hoặc kiểu lạ → undefined", () => {
    expect(searchTextParam.parse(undefined)).toBeUndefined();
    expect(searchTextParam.parse({ a: 1 })).toBeUndefined();
    expect(searchTextParam.parse(true)).toBeUndefined();
  });
  it("không cắt đôi cặp surrogate ở biên 200", () => {
    const out = searchTextParam.parse("a".repeat(199) + "😀😀")!;
    expect(out).toBe("a".repeat(199));
    expect(searchTextParam.parse("a".repeat(198) + "😀😀")).toBe("a".repeat(198) + "😀");
  });
  it("cắt ở 200 ký tự", () => {
    expect(searchTextParam.parse("a".repeat(500))).toHaveLength(SEARCH_MAX_LENGTH);
  });
});

describe("normalizeSearchText", () => {
  it("cắt khoảng trắng hai đầu, rỗng → undefined", () => {
    expect(normalizeSearchText("  #12 ")).toBe("#12");
    expect(normalizeSearchText("   ")).toBeUndefined();
    expect(normalizeSearchText("")).toBeUndefined();
    expect(normalizeSearchText(undefined)).toBeUndefined();
  });
});

describe("issueParam (027)", () => {
  it("nhận chuỗi 1–200 ký tự và số", () => {
    expect(issueParam.parse("I_A")).toBe("I_A");
    expect(issueParam.parse("x".repeat(200))).toHaveLength(200);
    expect(issueParam.parse(123)).toBe("123");
  });
  it("rỗng, quá dài, vắng hoặc kiểu lạ → undefined (không mở panel)", () => {
    expect(issueParam.parse("")).toBeUndefined();
    expect(issueParam.parse("x".repeat(201))).toBeUndefined();
    expect(issueParam.parse(undefined)).toBeUndefined();
    expect(issueParam.parse({ a: 1 })).toBeUndefined();
  });
});
