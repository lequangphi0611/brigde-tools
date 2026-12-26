import { describe, expect, it } from "vitest";
import { addVnDays, type VnDate } from "../../../../../shared/vn-date.ts";
import { acceptsDay, nextWorkingDay, shownOnDay } from "./plan-day.ts";

const d = (day: string) => day as VnDate;
const weekday = (day: VnDate) => new Date(`${day}T00:00:00Z`).getUTCDay();

describe("194 nextWorkingDay (AC-3)", () => {
  it.each([
    ["2026-12-01", "2026-12-02"], // Thứ Ba
    ["2026-12-03", "2026-12-04"], // Thứ Năm
    ["2026-12-04", "2026-12-07"], // Thứ Sáu
    ["2026-12-05", "2026-12-07"], // Thứ Bảy
    ["2026-12-06", "2026-12-07"], // Chủ nhật
    ["2026-12-31", "2027-01-01"], // ngày lễ chưa được bỏ qua
    ["2026-11-30", "2026-12-01"],
    ["2028-02-28", "2028-02-29"],
    ["2028-02-29", "2028-03-01"],
  ])("%s → %s", (today, next) => expect(nextWorkingDay(d(today))).toBe(next));

  it("từ lúc lên kế hoạch cho W tới hết ngày trước W, ngày kế hoạch vẫn là W; không bao giờ là cuối tuần", () => {
    for (let i = 0; i < 800; i += 1) {
      const from = addVnDays(d("2026-01-01"), i);
      const planned = nextWorkingDay(from);
      expect([0, 6]).not.toContain(weekday(planned));
      for (let day = from; day < planned; day = addVnDays(day, 1)) expect(nextWorkingDay(day)).toBe(planned);
    }
  });
});

describe("194 ngày được nhận (AC-11, AC-17)", () => {
  it("chỉ hôm nay và ngày kế hoạch", () => {
    const friday = d("2026-12-04");
    expect(acceptsDay(friday, friday)).toBe(true);
    expect(acceptsDay(friday, d("2026-12-07"))).toBe(true);
    for (const day of ["2026-12-03", "2026-12-05", "2026-12-06", "2026-12-08"]) expect(acceptsDay(friday, d(day))).toBe(false);
    expect(acceptsDay(d("2026-12-05"), d("2026-12-05"))).toBe(true);
  });
});

describe("194 mục hiện ở ngày D (AC-8)", () => {
  const day = d("2026-12-02");
  it("chưa xong thì hiện; xong trước 00:00 giờ VN của ngày đó thì không; xong trong hoặc sau ngày đó thì hiện", () => {
    expect(shownOnDay(null, day)).toBe(true);
    expect(shownOnDay("2026-12-01T16:59:59.999Z", day)).toBe(false);
    expect(shownOnDay("2026-12-01T17:00:00.000Z", day)).toBe(true);
    expect(shownOnDay("2026-12-02T10:00:00.000Z", day)).toBe(true);
  });
});
