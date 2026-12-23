import { afterEach, describe, expect, it } from "vitest";
import { jqlWindowOf, MAX_VN_RANGE_DAYS, parseVnDate, vnDateRangeOf, vnDatesOf, type VnDate } from "./vn-date.ts";

const d = (raw: string): VnDate => {
  const p = parseVnDate(raw);
  if (p === null) throw new Error(raw);
  return p;
};

/** Múi giờ tiến trình khác nhau (AC-14): kết quả không được đổi theo `TZ`. */
const ZONES = ["UTC", "America/Los_Angeles", "Asia/Ho_Chi_Minh", "Asia/Tokyo", "Pacific/Kiritimati", "Pacific/Pago_Pago"];
const originalTz = process.env["TZ"];
afterEach(() => {
  if (originalTz === undefined) delete process.env["TZ"];
  else process.env["TZ"] = originalTz;
});
function inEveryZone(check: () => void) {
  for (const zone of ZONES) {
    process.env["TZ"] = zone;
    check();
  }
}

describe("jqlWindowOf (090 D-2, AC-14)", () => {
  it("jqlWindowOf(2026-12-11, 2026-12-11) = 2026-12-10 … 2026-12-12; nới một ngày mỗi phía", () => {
    inEveryZone(() => {
      expect(jqlWindowOf(d("2026-12-11"), d("2026-12-11"))).toEqual({ from: "2026-12-10", to: "2026-12-12" });
      expect(jqlWindowOf(d("2026-12-01"), d("2026-12-31"))).toEqual({ from: "2026-11-30", to: "2027-01-01" });
    });
  });
});

describe("vnDateRangeOf, vnDatesOf (090 D-5)", () => {
  const today = d("2026-12-11");
  it("1–31 ngày, không sau hôm nay, from ≤ to", () => {
    expect(vnDateRangeOf(today, today, today)).toEqual({ from: today, to: today });
    expect(vnDateRangeOf(d("2026-11-11"), today, today)).toEqual({ from: "2026-11-11", to: today });
    expect(MAX_VN_RANGE_DAYS).toBe(31);
    expect(vnDateRangeOf(d("2026-11-10"), today, today)).toBeNull();
    expect(vnDateRangeOf(d("2026-12-12"), d("2026-12-12"), today)).toBeNull();
    expect(vnDateRangeOf(d("2026-12-10"), d("2026-12-12"), today)).toBeNull();
    expect(vnDateRangeOf(today, d("2026-12-10"), today)).toBeNull();
  });

  it("mọi ngày của khoảng, theo thứ tự", () => {
    expect(vnDatesOf({ from: d("2026-12-30"), to: d("2027-01-02") })).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(vnDatesOf({ from: today, to: today })).toEqual([today]);
  });
});
