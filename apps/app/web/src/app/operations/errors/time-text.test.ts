import { describe, expect, it } from "vitest";
import { at } from "./test-data.ts";
import { clockText, dayMonth, fullDay, timeOf, weekdayDay } from "./time-text.ts";

describe("giờ VN của trang Lỗi (225)", () => {
  it("theo giờ VN, không theo múi giờ máy: 17:30 UTC đã sang hôm sau", () => {
    expect(timeOf("2026-12-29T17:30:00.000Z")).toBe("00:30");
    expect(clockText("2026-12-29T17:30:00.000Z", "2026-12-30")).toBe("00:30");
  });
  it("hôm qua và ngày xa hơn", () => {
    expect(clockText(at("22:10"), "2026-12-30")).toBe("22:10");
    expect(clockText(at("22:10", "2026-12-29"), "2026-12-30")).toBe("22:10 hôm qua");
    expect(clockText(at("22:10", "2026-12-28"), "2026-12-30")).toBe("22:10 ngày 28/12");
    expect(clockText(at("22:10", "2026-12-31"), "2027-01-01")).toBe("22:10 hôm qua");
  });
  it("ngày và thứ", () => {
    expect([dayMonth("2026-12-30"), fullDay("2026-12-30")]).toEqual(["30/12", "30/12/2026"]);
    expect([weekdayDay("2026-12-29"), weekdayDay("2026-12-27"), weekdayDay("2026-12-28")]).toEqual(["T3 29/12", "CN 27/12", "T2 28/12"]);
  });
});
