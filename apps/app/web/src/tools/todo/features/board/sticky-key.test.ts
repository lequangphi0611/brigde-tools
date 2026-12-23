import { describe, expect, it } from "vitest";
import { createStickyKey } from "./sticky-key.ts";

const counter = () => {
  let n = 0;
  return () => `k${++n}`;
};

describe("khoá phía client của form tạo sticky (145 AC-10, 146 AC-10)", () => {
  it("gửi lại đúng (tên, màu) dùng khoá cũ; đổi tên hay màu thì khoá mới", () => {
    const keys = createStickyKey(counter());
    expect(keys.take("S", 1)).toBe("k1");
    keys.failed("internal");
    expect(keys.take("S", 1)).toBe("k1");
    expect(keys.take("S", 2)).toBe("k2");
    expect(keys.take("T", 2)).toBe("k3");
  });

  it("sticky_deleted: bỏ khoá đang giữ, lần sau tạo sticky mới", () => {
    const keys = createStickyKey(counter());
    keys.take("S", 1);
    keys.failed("sticky_deleted");
    expect(keys.take("S", 1)).toBe("k2");
  });
});
