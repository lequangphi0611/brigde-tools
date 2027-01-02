import { describe, expect, it } from "vitest";
import { hoursView } from "./hours-logic.ts";

const day = (d: string, counts: Record<number, number> = {}) => ({ day: d, counts: Array.from({ length: 24 }, (_, h) => counts[h] ?? 0) });

describe("lưới lỗi theo giờ (225 AC-10)", () => {
  it("nói hai giờ liền nhiều nhất và đọc được từng ngày", () => {
    const view = hoursView([day("2026-12-28"), day("2026-12-29", { 13: 1 }), day("2026-12-30", { 8: 1, 16: 40, 17: 2 })]);
    expect(view.summary).toBe("44 lỗi trong 7 ngày. Nhiều nhất từ 16:00 tới trước 18:00: 42 lỗi.");
    expect(view.sentences).toEqual(["T2 28/12: không có lỗi.", "T3 29/12: 1 lỗi. 13 giờ 1 lỗi", "T4 30/12: 43 lỗi. 8 giờ 1 lỗi, 16 giờ 40 lỗi, 17 giờ 2 lỗi"]);
  });
  it("dưới 10 lỗi, hoặc hai giờ cao nhất chưa tới nửa thì không khẳng định", () => {
    expect(hoursView([day("2026-12-30", { 9: 9 })]).summary).toBe("9 lỗi trong 7 ngày. Chưa thấy giờ nào nhiều hẳn.");
    expect(hoursView([day("2026-12-30", { 8: 4, 11: 4, 15: 4 })]).summary).toBe("12 lỗi trong 7 ngày. Chưa thấy giờ nào nhiều hẳn.");
  });
  it("giờ có lỗi đứng đầu khoảng được nói", () => {
    expect(hoursView([day("2026-12-30", { 16: 20 })]).summary).toContain("từ 16:00 tới trước 18:00");
    expect(hoursView([day("2026-12-30", { 23: 20 })]).summary).toContain("từ 22:00 tới trước 24:00");
  });
  it("hiện 8h tới 18h, nới ra khi có lỗi ngoài khoảng; mức đậm theo số lớn nhất", () => {
    const plain = hoursView([day("2026-12-30", { 9: 1, 10: 6, 11: 3 })]);
    expect([plain.hours[0], plain.hours.at(-1)]).toEqual([8, 18]);
    expect(plain.rows[0]!.cells.slice(0, 4)).toEqual([{ count: 0, level: 0 }, { count: 1, level: 1 }, { count: 6, level: 3 }, { count: 3, level: 2 }]);
    const wide = hoursView([day("2026-12-30", { 2: 1, 22: 1 })]);
    expect([wide.hours[0], wide.hours.at(-1)]).toEqual([2, 22]);
  });
});
