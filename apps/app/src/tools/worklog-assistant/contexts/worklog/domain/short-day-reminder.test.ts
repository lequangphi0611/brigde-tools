import { afterEach, describe, expect, it } from "vitest";
import { shortDayCountOf, shortDayWindowOf, windowChunksOf } from "./short-day-reminder.ts";
import { addVnDays, parseVnDate, vnDatesOf, vnDaysBetween, type VnDate } from "./vn-date.ts";
import { SHORT_DAY_THRESHOLD_SECONDS } from "./worklog-calendar.ts";

const d = (raw: string): VnDate => {
  const p = parseVnDate(raw);
  if (p === null) throw new Error(raw);
  return p;
};
const TODAY = d("2026-12-11");

/** AC-13: kết quả không đổi theo múi giờ của tiến trình. */
const ZONES = ["UTC", "Asia/Ho_Chi_Minh", "America/Los_Angeles", "Pacific/Kiritimati", "Pacific/Pago_Pago"];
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

/** Tổng giây mỗi ngày của khoảng: mặc định 0, ghi đè theo bảng. */
function totals(from: string, to: string, overrides: Record<string, number> = {}): Map<VnDate, number> {
  const map = new Map<VnDate, number>();
  for (const date of vnDatesOf({ from: d(from), to: d(to) })) map.set(date, overrides[date] ?? 0);
  return map;
}

describe("shortDayWindowOf (092 D-1, AC-13)", () => {
  it.each([
    ["liên kết trước tháng trước → ngày 1 tháng trước", "2026-09-15", "2026-12-11", { from: "2026-11-01", to: "2026-12-10" }],
    ["liên kết đúng ngày 1 tháng trước", "2026-11-01", "2026-12-11", { from: "2026-11-01", to: "2026-12-10" }],
    ["liên kết trong tháng trước → ngày liên kết", "2026-11-20", "2026-12-11", { from: "2026-11-20", to: "2026-12-10" }],
    ["liên kết trong tháng này → ngày liên kết", "2026-12-03", "2026-12-11", { from: "2026-12-03", to: "2026-12-10" }],
    ["liên kết hôm qua → một ngày", "2026-12-10", "2026-12-11", { from: "2026-12-10", to: "2026-12-10" }],
    ["hôm nay là ngày 1 → chỉ tháng trước", "2026-09-15", "2026-12-01", { from: "2026-11-01", to: "2026-11-30" }],
    ["vắt năm", "2026-09-15", "2027-01-05", { from: "2026-12-01", to: "2027-01-04" }],
    ["hôm nay 01/01 → tháng 12 năm trước", "2025-01-01", "2027-01-01", { from: "2026-12-01", to: "2026-12-31" }],
    ["liên kết 29/02 năm nhuận", "2028-02-29", "2028-03-10", { from: "2028-02-29", to: "2028-03-09" }],
    ["tháng 3 năm nhuận, liên kết cũ", "2020-06-01", "2028-03-10", { from: "2028-02-01", to: "2028-03-09" }],
  ])("%s, mọi TZ", (_label, linked, today, want) => {
    inEveryZone(() => expect(shortDayWindowOf(d(linked), d(today))).toEqual(want));
  });

  it("liên kết hôm nay hoặc tương lai → null", () => {
    expect(shortDayWindowOf(TODAY, TODAY)).toBeNull();
    expect(shortDayWindowOf(d("2026-12-12"), TODAY)).toBeNull();
    expect(shortDayWindowOf(d("2027-03-01"), TODAY)).toBeNull();
  });

  it("không bao giờ lùi trước 2000-01-01", () => {
    expect(shortDayWindowOf(d("2000-01-01"), d("2000-01-10"))).toEqual({ from: "2000-01-01", to: "2000-01-09" });
  });
});

describe("windowChunksOf (092 D-1, AC-13)", () => {
  it("cắt đúng ranh giới tháng, theo thứ tự, mọi TZ", () => {
    inEveryZone(() => {
      expect(windowChunksOf({ from: d("2026-11-01"), to: d("2026-12-10") })).toEqual([
        { from: "2026-11-01", to: "2026-11-30" },
        { from: "2026-12-01", to: "2026-12-10" },
      ]);
      expect(windowChunksOf({ from: d("2026-12-03"), to: d("2026-12-10") })).toEqual([{ from: "2026-12-03", to: "2026-12-10" }]);
      expect(windowChunksOf({ from: d("2026-11-01"), to: d("2026-11-30") })).toEqual([{ from: "2026-11-01", to: "2026-11-30" }]);
      expect(windowChunksOf({ from: d("2026-12-01"), to: d("2027-01-04") })).toEqual([
        { from: "2026-12-01", to: "2026-12-31" },
        { from: "2027-01-01", to: "2027-01-04" },
      ]);
    });
  });

  it.each([
    ["2027-02-01", "2027-03-31", "2027-02-28", 28],
    ["2028-02-01", "2028-03-31", "2028-02-29", 29],
    ["2026-11-01", "2026-12-31", "2026-11-30", 30],
    ["2026-10-01", "2026-11-30", "2026-10-31", 31],
  ])("cửa sổ cả hai tháng %s..%s: khoảng đầu tới %s (%i ngày), mỗi khoảng ≤ 31 ngày", (from, to, firstEnd, firstDays) => {
    const chunks = windowChunksOf({ from: d(from), to: d(to) });
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toEqual({ from, to: firstEnd });
    expect(chunks[1]).toEqual({ from: addVnDays(d(firstEnd), 1), to });
    expect(vnDaysBetween(chunks[0]!.from, chunks[0]!.to) + 1).toBe(firstDays);
    for (const c of chunks) expect(vnDaysBetween(c.from, c.to) + 1).toBeLessThanOrEqual(31);
  });

  it("mọi cửa sổ có thể của shortDayWindowOf: ≤ 2 khoảng, liền nhau, phủ đúng cửa sổ", () => {
    for (let today = d("2026-01-01"); today <= d("2028-12-31"); today = addVnDays(today, 1)) {
      const window = shortDayWindowOf(d("2020-01-01"), today);
      if (window === null) throw new Error(today);
      const chunks = windowChunksOf(window);
      expect(chunks.length).toBeLessThanOrEqual(2);
      expect(chunks[0]!.from).toBe(window.from);
      expect(chunks[chunks.length - 1]!.to).toBe(window.to);
      if (chunks.length === 2) expect(chunks[1]!.from).toBe(addVnDays(chunks[0]!.to, 1));
      for (const c of chunks) expect(vnDaysBetween(c.from, c.to) + 1).toBeLessThanOrEqual(31);
    }
  });
});

describe("shortDayCountOf (092 D-1, AC-13: nguyên luật 091)", () => {
  /** DATA_CAL của 091 theo ngày (tháng 11 chỉ 30/11 1h). */
  const DATA_CAL = {
    "2026-11-30": 3600,
    "2026-12-01": 25200,
    "2026-12-02": 25140,
    "2026-12-05": 7200,
    "2026-12-07": 28800,
    "2026-12-08": 25200,
    "2026-12-10": 27000,
  };

  it("cửa sổ [01/11, 10/12] của DATA_CAL → 25 (21 ngày tháng 11 + 02, 03, 04, 09/12), mọi TZ", () => {
    inEveryZone(() => expect(shortDayCountOf({ from: d("2026-11-01"), to: d("2026-12-10") }, TODAY, totals("2026-11-01", "2026-12-10", DATA_CAL), [])).toBe(25));
  });

  it("liên kết 03/12 → 3; ngày nghỉ 04/12 → bớt một; ngày nghỉ T7 không đổi gì", () => {
    const window = { from: d("2026-12-03"), to: d("2026-12-10") };
    const t = totals("2026-12-03", "2026-12-10", DATA_CAL);
    expect(shortDayCountOf(window, TODAY, t, [])).toBe(3);
    expect(shortDayCountOf(window, TODAY, t, [d("2026-12-04")])).toBe(2);
    expect(shortDayCountOf(window, TODAY, t, [d("2026-12-05"), d("2026-12-20")])).toBe(3);
  });

  it("25199 giây là thiếu, 25200 là đủ; T7/CN không bao giờ tính", () => {
    const window = { from: d("2026-12-04"), to: d("2026-12-07") }; // T6, T7, CN, T2
    expect(shortDayCountOf(window, TODAY, totals("2026-12-04", "2026-12-07", { "2026-12-04": SHORT_DAY_THRESHOLD_SECONDS - 1, "2026-12-07": SHORT_DAY_THRESHOLD_SECONDS }), [])).toBe(1);
    expect(shortDayCountOf(window, TODAY, totals("2026-12-04", "2026-12-07", { "2026-12-04": SHORT_DAY_THRESHOLD_SECONDS, "2026-12-07": SHORT_DAY_THRESHOLD_SECONDS }), [])).toBe(0);
  });

  it("thiếu tổng một ngày trong cửa sổ → ném lỗi lập trình (không đếm một phần)", () => {
    const t = totals("2026-12-01", "2026-12-10");
    t.delete(d("2026-12-06"));
    expect(() => shortDayCountOf({ from: d("2026-12-01"), to: d("2026-12-10") }, TODAY, t, [])).toThrow();
  });
});
