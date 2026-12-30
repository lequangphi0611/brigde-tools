import { describe, expect, it } from "vitest";
import { longWhen, remaining, shortWhen, vnParts, weekdayOf } from "./time-logic.ts";

describe("ngày giờ tự log theo giờ VN của server (205)", () => {
  it("đổi ISO sang ngày giờ VN, không theo múi giờ máy", () => {
    expect(vnParts("2026-12-29T18:30:00Z")).toEqual({ date: "2026-12-30", time: "01:30" });
  });

  it("'mai' chỉ khi là ngày sau today của server; còn lại ghi thứ và ngày", () => {
    expect(shortWhen("2026-12-30T03:00:00Z", "2026-12-29")).toBe("10:00 mai");
    expect(shortWhen("2026-12-28T03:00:00Z", "2026-12-25")).toBe("10:00 T2 28/12");
    expect(shortWhen("2026-12-29T11:00:00Z", "2026-12-29")).toBe("18:00 T3 29/12");
    expect(shortWhen("2027-01-03T03:00:00Z", "2027-01-01")).toBe("10:00 CN 03/01");
  });

  it("câu dài và thời gian còn lại", () => {
    expect(longWhen("2026-12-30T03:00:00Z")).toBe("10:00 Thứ Tư, 30/12");
    expect(remaining("2026-12-30T03:00:00Z", "2026-12-29T07:00:00Z")).toBe("còn 20 giờ");
    expect(remaining("2026-12-29T07:45:30Z", "2026-12-29T07:00:00Z")).toBe("còn 45 phút");
    expect(remaining("2027-01-01T07:00:00Z", "2026-12-29T07:00:00Z")).toBe("còn 3 ngày");
    expect(remaining("2026-12-29T07:00:00Z", "2026-12-29T07:00:00Z")).toBeNull();
    expect(weekdayOf("2026-12-26")).toBe(6);
    expect(weekdayOf("2026-12-27")).toBe(7);
  });
});
