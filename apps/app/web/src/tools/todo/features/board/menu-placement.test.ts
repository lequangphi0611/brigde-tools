import { describe, expect, it } from "vitest";
import { menuPlacement, type MenuAnchor } from "./menu-placement.ts";

const size = { width: 256, height: 220 };
const desktop = { width: 1280, height: 800 };
const phone = { width: 375, height: 667 };
const anchor = (left: number, top: number, barRight: number | null = null): MenuAnchor => ({
  trigger: { left, right: left + 28, top },
  row: { top, bottom: top + 32 },
  barRight,
});

describe("menuPlacement", () => {
  it("bên phải ⋯, mép trên ngang ⋯", () => {
    expect(menuPlacement(anchor(270, 200), size, desktop)).toEqual({ left: 302, top: 200, maxHeight: 592 });
  });

  it("tính từ ⋯ của dải tên khi thanh cuộn làm ⋯ của dòng lùi vào", () => {
    expect(menuPlacement(anchor(262, 200, 298), size, desktop).left).toBe(302);
  });

  it("thiếu chỗ dưới thì đẩy lên, vẫn bên phải", () => {
    expect(menuPlacement(anchor(270, 700), size, desktop)).toEqual({ left: 302, top: 572, maxHeight: 220 });
  });

  it("không đủ chỗ bên phải thì bên trái ⋯, dưới dòng", () => {
    expect(menuPlacement(anchor(1220, 200), size, desktop)).toEqual({ left: 960, top: 236, maxHeight: 556 });
  });

  it("bên trái, dưới không đủ mà trên rộng hơn thì lật lên", () => {
    expect(menuPlacement(anchor(330, 600), size, phone)).toEqual({ left: 70, top: 376, maxHeight: 220 });
  });

  it("lật lên thì menu cao thêm lúc mở vẫn dừng trên dòng (cuộn bên trong)", () => {
    const { top, maxHeight } = menuPlacement(anchor(330, 600), size, phone);
    expect(top + maxHeight).toBe(600 - 4);
  });

  it("lật lên mà dòng nằm dưới đáy khung nhìn thì menu không tràn đáy", () => {
    expect(menuPlacement(anchor(330, 700), size, phone)).toEqual({ left: 70, top: 439, maxHeight: 220 });
  });

  it("kẹp mép trái khi ⋯ gần mép trái mà bên phải không đủ", () => {
    expect(menuPlacement(anchor(100, 100), size, { width: 300, height: 667 }).left).toBe(8);
  });

  it("không đủ cao cả hai phía thì lấy phía rộng hơn và cuộn bên trong", () => {
    expect(menuPlacement(anchor(330, 100), { width: 256, height: 500 }, { width: 375, height: 320 })).toEqual({ left: 70, top: 136, maxHeight: 176 });
  });

  it("bên phải mà cao hơn khung nhìn thì sát trên và cuộn", () => {
    expect(menuPlacement(anchor(270, 100), { width: 256, height: 500 }, { width: 1280, height: 320 })).toEqual({ left: 302, top: 8, maxHeight: 304 });
  });
});
