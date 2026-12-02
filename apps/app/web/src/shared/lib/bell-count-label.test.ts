import { describe, expect, it } from "vitest";
import { bellCountLabel, bellDescription } from "./bell-count-label.ts";

describe("bellCountLabel", () => {
  it("0 (hoặc âm) → null", () => {
    expect(bellCountLabel(0)).toBeNull();
    expect(bellCountLabel(-1)).toBeNull();
  });
  it("1…99 hiện số, từ 100 hiện 99+", () => {
    expect(bellCountLabel(1)).toBe("1");
    expect(bellCountLabel(99)).toBe("99");
    expect(bellCountLabel(100)).toBe("99+");
    expect(bellCountLabel(250)).toBe("99+");
  });
});

describe("bellDescription", () => {
  it("dùng số thật", () => {
    expect(bellDescription(0)).toBe("Không có issue chưa đọc");
    expect(bellDescription(1)).toBe("1 issue chưa đọc");
    expect(bellDescription(150)).toBe("150 issue chưa đọc");
  });
});
