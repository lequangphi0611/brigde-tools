import { describe, expect, it } from "vitest";
import { addVnDays, type VnDate } from "../../../../../shared/vn-date.ts";
import { boardIdleness } from "./board-idle.ts";

const TODAY = "2026-12-30" as VnDate;
const ago = (n: number): VnDate => addVnDays(TODAY, -n);
const idle = (opened: number | null, baselined: number | null, counted: number | null, resumed: number | null = null) => {
  const day = (n: number | null) => (n === null ? null : ago(n));
  return boardIdleness({ lastOpenedOn: day(opened), baselinedOn: day(baselined), resumedOn: day(resumed), countedSince: day(counted) }, TODAY);
};

describe("boardIdleness (228 AC-6)", () => {
  it("đếm từ lần mở cuối", () => {
    expect(idle(34, 200, 40)).toEqual({ idleDays: 34, lastOpenedOn: ago(34) });
    expect(idle(0, 200, 40)).toEqual({ idleDays: 0, lastOpenedOn: TODAY });
    expect(idle(40, 200, 40)).toEqual({ idleDays: 40, lastOpenedOn: ago(40) });
  });

  it("018: quét lại thì đếm lại từ ngày bấm", () => {
    expect(idle(60, 200, 90, 5)).toEqual({ idleDays: 5, lastOpenedOn: null });
    expect(idle(3, 200, 90, 5)).toEqual({ idleDays: 3, lastOpenedOn: ago(3) });
    expect(idle(60, 200, 40, 90)).toEqual({ idleDays: 40, lastOpenedOn: null });
  });

  it("chưa ai mở thì đếm từ ngày app bắt đầu đếm, hoặc ngày board được quét lần đầu, ngày nào muộn hơn", () => {
    expect(idle(null, 200, 40)).toEqual({ idleDays: 40, lastOpenedOn: null });
    expect(idle(null, 10, 40)).toEqual({ idleDays: 10, lastOpenedOn: null });
  });

  it("gỡ rồi thêm lại: dấu của lần trước không tính", () => {
    expect(idle(50, 10, 90)).toEqual({ idleDays: 10, lastOpenedOn: null });
    expect(idle(5, 10, 90)).toEqual({ idleDays: 5, lastOpenedOn: ago(5) });
  });

  it("chưa quét xong lần đầu, hoặc chưa đếm được gì thì không nói", () => {
    expect([idle(50, null, 90), idle(null, 200, null)]).toEqual([null, null]);
  });

  it("đồng hồ từng chạy trước: ngày ở tương lai coi như hôm nay", () => {
    expect(idle(-3, 200, 90)!.idleDays).toBe(0);
  });
});
