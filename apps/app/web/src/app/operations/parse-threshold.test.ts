import { describe, expect, it } from "vitest";
import { parseThreshold } from "./parse-threshold.ts";

describe("parseThreshold", () => {
  const range = { min: 7, max: 180 };
  it("chỉ nhận số nguyên trong khoảng", () => {
    expect(parseThreshold(" 30 ", range)).toBe(30);
    expect(parseThreshold("7", range)).toBe(7);
    expect(parseThreshold("180", range)).toBe(180);
    for (const bad of ["6", "181", "", "1,5", "30.0", "abc", "-7", "1e2"]) expect(parseThreshold(bad, range)).toBeNull();
  });
});
