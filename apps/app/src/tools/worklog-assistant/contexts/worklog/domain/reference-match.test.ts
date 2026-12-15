import { describe, expect, it } from "vitest";
import { referenceMatches } from "./reference-match.ts";

describe("referenceMatches (096 D-2, AC-11; ngữ nghĩa 093 D-3)", () => {
  it.each([
    ["ABC-{số}", "(ABC-12) sửa", true],
    ["ABC-{số}", "XABC-12", false],
    ["ABC-{số}", "ABC-123", true],
    ["ABC-{số}", "abc-7 xong", true],
    ["ABC-{số}", "ABC-", false],
    ["ABC-{số}", "ABC-x1", false],
    ["sao-mai/{tên}#{số}", "Sửa form sao-mai/web#12", true],
    ["sao-mai/{tên}#{số}", "SAO-MAI/Web#12", true],
    ["sao-mai/{tên}#{số}", "sao-mai/web#", false],
    ["sao-mai/{tên}#{số}", "sao-mai/#12", false],
    ["sao-mai/{tên}#{số}", "xsao-mai/web#12", false],
    ["sao-mai/{tên}#{số}", "(sao-mai/web.v2_x#3)", true],
  ])("%s trong %j → %s", (pattern, text, want) => {
    expect(referenceMatches(pattern, text)).toBe(want);
  });

  it("mẫu bắt đầu bằng ký tự không phải chữ/số: ký tự trước tuỳ ý", () => {
    expect(referenceMatches("#{số}", "x#12")).toBe(true);
    expect(referenceMatches("#{số}", "#12")).toBe(true);
  });

  it(".  ?  *  (  là ký tự thường, không phải regex", () => {
    expect(referenceMatches("v.{số}", "v.12")).toBe(true);
    expect(referenceMatches("v.{số}", "vx12")).toBe(false);
    expect(referenceMatches("a?{số}", "a?1")).toBe(true);
    expect(referenceMatches("a?{số}", "1")).toBe(false);
    expect(referenceMatches("*({tên})", "x *(web)")).toBe(true);
    expect(referenceMatches("*({tên})", "x *web)")).toBe(false);
  });

  it("chỗ trống ăn trọn lớp, không quay lui: {tên}.git không khớp vì {tên} ăn cả .git", () => {
    expect(referenceMatches("{tên}.git", "web.git")).toBe(false);
    expect(referenceMatches("{tên}/x", "repo/x")).toBe(true);
  });

  it("chỗ trống đầu mẫu: không bắt đầu giữa một dãy (ăn trọn)", () => {
    const digits = "1".repeat(25);
    expect(referenceMatches("{số}-A", `${digits}-A`)).toBe(false);
    expect(referenceMatches("{số}-A", "id 12-A")).toBe(true);
  });

  it("{số} tối đa 18 chữ số, {tên} tối đa 100 ký tự", () => {
    expect(referenceMatches("ABC-{số}", `ABC-${"9".repeat(18)}`)).toBe(true);
    expect(referenceMatches("ABC-{số}", `ABC-${"9".repeat(19)}`)).toBe(false);
    expect(referenceMatches("r/{tên}#1", `r/${"a".repeat(100)}#1`)).toBe(true);
    expect(referenceMatches("r/{tên}#1", `r/${"a".repeat(101)}#1`)).toBe(false);
  });

  it("so sau NFC, không phân biệt hoa thường với chữ có dấu", () => {
    const nfd = "Đơn-{số}".normalize("NFD");
    expect(referenceMatches(nfd, "đơn-5".normalize("NFC"))).toBe(true);
    expect(referenceMatches("đơn-{số}", "ĐƠN-5".normalize("NFD"))).toBe(true);
  });

  it("mẫu sai dạng → không khớp", () => {
    expect(referenceMatches("ABC-12", "ABC-12")).toBe(false);
    expect(referenceMatches("{số}", "12")).toBe(false);
    expect(referenceMatches("{tên}{số}x", "ab12x")).toBe(false);
    expect(referenceMatches("A{x}", "A{x}")).toBe(false);
    expect(referenceMatches("", "abc")).toBe(false);
  });

  it("mẫu dài trên chuỗi dài không chậm bất thường", () => {
    const pattern = `${"a".repeat(140)}{tên}${"b".repeat(150)}`;
    const text = "a".repeat(1000);
    const t0 = performance.now();
    expect(referenceMatches(pattern, text)).toBe(false);
    expect(referenceMatches("x{số}y", "x1".repeat(5000))).toBe(false);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});
