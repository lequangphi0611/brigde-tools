import { describe, expect, it } from "vitest";
import { formatRate } from "./push-label.ts";

describe("formatRate", () => {
  it("một chữ số thập phân, dấu phẩy", () => {
    expect(formatRate(0)).toBe("0,0");
    expect(formatRate(1.25)).toBe("1,3");
    expect(formatRate(12)).toBe("12,0");
  });
  it("giá trị không hợp lệ hoặc âm về 0,0", () => {
    expect(formatRate(-1)).toBe("0,0");
    expect(formatRate(Number.NaN)).toBe("0,0");
  });
});
