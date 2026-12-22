import { describe, expect, it } from "vitest";
import { isOutOfViewport, oneLineOf, tooltipMaxWidth, tooltipPlacement } from "./tooltip-placement.ts";

const VP = { width: 1280, height: 800 };
const NARROW = { width: 390, height: 844 };

describe("113 tooltipPlacement", () => {
  it("đủ chỗ: dưới trigger 4px, căn trái theo trigger, maxHeight = chỗ phía dưới", () => {
    const p = tooltipPlacement({ top: 100, bottom: 120, left: 300 }, { width: 400, height: 200 }, VP);
    expect(p).toEqual({ side: "below", top: 124, left: 300, maxHeight: 800 - 8 - 124 });
  });

  it("dưới thiếu chỗ, trên rộng hơn: lật lên, cạnh dưới cách trigger 4px", () => {
    const p = tooltipPlacement({ top: 700, bottom: 720, left: 300 }, { width: 400, height: 200 }, VP);
    expect(p.side).toBe("above");
    expect(p.top + 200).toBe(700 - 4);
    expect(p.maxHeight).toBe(700 - 4 - 8);
  });

  it("dưới thiếu chỗ nhưng trên còn hẹp hơn: vẫn ở dưới, cao tối đa = chỗ dưới (cuộn bên trong), trọn trong khung nhìn", () => {
    const p = tooltipPlacement({ top: 380, bottom: 400, left: 16 }, { width: 374, height: 900 }, NARROW);
    expect(p.side).toBe("below");
    expect(p.top).toBe(404);
    expect(p.maxHeight).toBe(844 - 8 - 404);
    expect(p.top + Math.min(900, p.maxHeight)).toBeLessThanOrEqual(844 - 8);
  });

  it("cả hai phía thiếu chỗ, trên rộng hơn: lên trên, không vượt mép trên", () => {
    const p = tooltipPlacement({ top: 500, bottom: 520, left: 16 }, { width: 374, height: 900 }, NARROW);
    expect(p.side).toBe("above");
    expect(p.maxHeight).toBe(500 - 4 - 8);
    expect(p.top).toBe(8);
    expect(p.top + Math.min(900, p.maxHeight)).toBe(500 - 4);
  });

  it("kẹp ngang trong [8, rộng − 8]", () => {
    expect(tooltipPlacement({ top: 100, bottom: 120, left: 1100 }, { width: 400, height: 50 }, VP).left).toBe(1280 - 8 - 400);
    expect(tooltipPlacement({ top: 100, bottom: 120, left: -30 }, { width: 400, height: 50 }, VP).left).toBe(8);
    // Rộng bằng khung nhìn − 16: luôn ở 8.
    expect(tooltipPlacement({ top: 100, bottom: 120, left: 200 }, { width: 374, height: 50 }, NARROW).left).toBe(8);
  });

  it("trigger một phần ngoài khung nhìn: tooltip vẫn kẹp trong [8, cao − 8]", () => {
    const p = tooltipPlacement({ top: -40, bottom: -10, left: 100 }, { width: 200, height: 100 }, VP);
    expect(p.top).toBe(8);
    expect(p.top + 100).toBeLessThanOrEqual(800 - 8);
  });

  it("bề rộng tối đa: min(480, rộng − 16)", () => {
    expect(tooltipMaxWidth(1280)).toBe(480);
    expect(tooltipMaxWidth(390)).toBe(374);
    expect(tooltipMaxWidth(10)).toBe(0);
  });

  it("trigger ra khỏi khung nhìn", () => {
    expect(isOutOfViewport({ top: 10, bottom: 30, left: 10, right: 100 }, VP)).toBe(false);
    expect(isOutOfViewport({ top: -30, bottom: 0, left: 10, right: 100 }, VP)).toBe(true);
    expect(isOutOfViewport({ top: 800, bottom: 820, left: 10, right: 100 }, VP)).toBe(true);
    expect(isOutOfViewport({ top: 10, bottom: 30, left: -100, right: 0 }, VP)).toBe(true);
    expect(isOutOfViewport({ top: 10, bottom: 30, left: 1280, right: 1300 }, VP)).toBe(true);
  });
});

describe("113 oneLineOf", () => {
  it("xuống dòng thành dấu cách, còn lại nguyên văn", () => {
    expect(oneLineOf("Review PR sao-mai/web#15\nvà họp với team <b>QA</b>")).toBe("Review PR sao-mai/web#15 và họp với team <b>QA</b>");
    expect(oneLineOf("a\n\nb")).toBe("a  b");
    expect(oneLineOf("a\r\nb\rc")).toBe("a b c");
    expect(oneLineOf("テスト 🙂 x")).toBe("テスト 🙂 x");
  });
});
