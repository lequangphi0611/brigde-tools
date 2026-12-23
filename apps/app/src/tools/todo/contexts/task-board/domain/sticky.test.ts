import { describe, expect, it } from "vitest";
import { MAX_STICKIES, parseStickyColor, parseStickyName, stickyLimitReached, stickyNameTaken } from "./sticky.ts";

describe("145 tên sticky", () => {
  it("chuẩn hoá NFC, bỏ khoảng trắng hai đầu", () => {
    expect(parseStickyName("  Việc chung  ".normalize("NFD"))).toEqual({ ok: true, name: "Việc chung" });
  });

  it("1–40 ký tự đếm theo ký tự Unicode (AC-10)", () => {
    expect(parseStickyName("")).toEqual({ ok: false });
    expect(parseStickyName("   ")).toEqual({ ok: false });
    expect(parseStickyName("a".repeat(40))).toMatchObject({ ok: true });
    expect(parseStickyName("a".repeat(41))).toEqual({ ok: false });
    expect(parseStickyName("😀".repeat(40))).toMatchObject({ ok: true });
    expect(parseStickyName("ệ".normalize("NFD").repeat(40))).toMatchObject({ ok: true });
  });

  it("một dòng, không ký tự điều khiển (AC-19)", () => {
    for (const bad of ["a\nb", "a\rb", "a\tb", "a\u0000b", "a\u007Fb", "a\u0085b", "a\u2028b", "a\u2029b", "a\uD800b"]) {
      expect([bad, parseStickyName(bad)]).toEqual([bad, { ok: false }]);
    }
  });

  it("trùng tên không phân biệt hoa thường, NFC/NFD (AC-10)", () => {
    const existing = [{ name: "Việc chung" }];
    expect(stickyNameTaken("việc CHUNG", existing)).toBe(true);
    expect(stickyNameTaken("Việc chung".normalize("NFD"), existing)).toBe(true);
    expect(stickyNameTaken("Việc riêng", existing)).toBe(false);
  });

  it("146 AC-3: trùng tên bỏ qua chính sticky đang sửa", () => {
    const existing = [{ id: 1, name: "Việc chung" }, { id: 2, name: "Dự án" }];
    expect(stickyNameTaken("việc Chung", existing, 1)).toBe(false);
    expect(stickyNameTaken(" dự ÁN ", existing, 1)).toBe(true);
    expect(stickyNameTaken("việc Chung", existing)).toBe(true);
  });

  it("tối đa 20 sticky", () => {
    expect(MAX_STICKIES).toBe(20);
    expect(stickyLimitReached(19)).toBe(false);
    expect(stickyLimitReached(20)).toBe(true);
  });

  it("màu là số nguyên 1–6", () => {
    for (const n of [1, 2, 3, 4, 5, 6]) expect(parseStickyColor(n)).toEqual({ ok: true, color: n });
    for (const n of [0, 7, -1, 1.5, Number.NaN]) expect(parseStickyColor(n)).toEqual({ ok: false });
  });
});
