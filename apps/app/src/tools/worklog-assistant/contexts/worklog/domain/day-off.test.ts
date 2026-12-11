import { describe, expect, it } from "vitest";
import { dayOffDecisionOf } from "./day-off.ts";
import type { VnDate } from "./vn-date.ts";

const TODAY = "2026-12-11" as VnDate; // maxDate 2027-12-12

describe("dayOffDecisionOf (091 D-4, AC-15, AC-17)", () => {
  it.each(["2026-12-03", "2026-12-11", "2026-11-02", "2000-01-03", "2027-12-10", "2026-12-24"])("nhận ngày làm việc %s (quá khứ, hôm nay, tương lai)", (raw) => {
    expect(dayOffDecisionOf(raw, TODAY)).toEqual({ ok: true, date: raw });
  });

  it.each(["2026-12-05", "2026-12-06", "2027-12-12", "2000-01-01"])("T7/CN %s → not_a_workday", (raw) => {
    expect(dayOffDecisionOf(raw, TODAY)).toEqual({ ok: false, error: "not_a_workday" });
  });

  it.each(["2027-12-13", "1999-12-31", "2026-02-30", "2026-12-3", "", "abc", "2026-12-03T00:00"])("ngày sai %j → invalid_date (trước luật T7/CN)", (raw) => {
    expect(dayOffDecisionOf(raw, TODAY)).toEqual({ ok: false, error: "invalid_date" });
  });

  it("sau maxDate là invalid_date kể cả T7/CN", () => {
    expect(dayOffDecisionOf("2027-12-18", TODAY)).toEqual({ ok: false, error: "invalid_date" });
  });
});
