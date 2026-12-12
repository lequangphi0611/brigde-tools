import { afterEach, describe, expect, it } from "vitest";
import { parseVnDate, type VnDate } from "./vn-date.ts";
import {
  baseStatusOf,
  CALENDAR_MAX_AHEAD_DAYS,
  calendarMaxDateOf,
  calendarOf,
  calendarPeriodOf,
  dayStatusOf,
  isWorkday,
  monthOf,
  monthPeriodOf,
  parseCalendarMonth,
  readableRangeOf,
  SHORT_DAY_THRESHOLD_SECONDS,
  vnWeekdayOf,
  weekPeriodOf,
  type CalendarPeriod,
  type DayBaseStatus,
} from "./worklog-calendar.ts";

const d = (raw: string): VnDate => {
  const p = parseVnDate(raw);
  if (p === null) throw new Error(raw);
  return p;
};
const TODAY = d("2026-12-11");

/** AC-15: kết quả không đổi theo múi giờ của tiến trình. */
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

describe("vnWeekdayOf, isWorkday (091 D-1, AC-15)", () => {
  it.each([
    ["2026-12-01", 2],
    ["2026-12-06", 7],
    ["2026-12-07", 1],
    ["2026-12-11", 5],
    ["2026-12-12", 6],
    ["2000-01-01", 6],
    ["2000-01-03", 1],
    ["2028-02-29", 2],
    ["2027-12-12", 7],
    ["2027-12-10", 5],
  ])("%s → %i, mọi TZ", (raw, want) => {
    inEveryZone(() => expect(vnWeekdayOf(d(raw))).toBe(want));
  });

  it("ngày làm việc là T2–T6", () => {
    const week = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];
    expect(week.map((x) => isWorkday(d(x)))).toEqual([true, true, true, true, true, false, false]);
  });
});

describe("kỳ tháng, kỳ tuần (091 D-1, AC-15)", () => {
  it.each([
    ["2026-02", "2026-02-01", "2026-02-28"],
    ["2028-02", "2028-02-01", "2028-02-29"],
    ["2000-02", "2000-02-01", "2000-02-29"],
    ["2100-02", "2100-02-01", "2100-02-28"],
    ["2026-11", "2026-11-01", "2026-11-30"],
    ["2026-12", "2026-12-01", "2026-12-31"],
    ["2000-01", "2000-01-01", "2000-01-31"],
  ])("monthPeriodOf(%s) = %s … %s", (raw, from, to) => {
    inEveryZone(() => expect(monthPeriodOf(raw)).toEqual({ view: "month", from, to }));
  });

  it.each(["2026-1", "2026-00", "2026-13", "1999-12", "26-12", "2026-12-01", "", " 2026-12", "2026/12", "２026-12"])("tháng sai %j → null", (raw) => {
    expect(parseCalendarMonth(raw)).toBeNull();
    expect(monthPeriodOf(raw)).toBeNull();
  });

  it("parseCalendarMonth trả năm, tháng", () => {
    expect(parseCalendarMonth("2027-01")).toEqual({ year: 2027, month: 1 });
  });

  it.each([
    ["2026-12-03", "2026-11-30", "2026-12-06"],
    ["2026-12-31", "2026-12-28", "2027-01-03"],
    ["2026-12-07", "2026-12-07", "2026-12-13"],
    ["2026-12-13", "2026-12-07", "2026-12-13"],
    ["2000-01-01", "1999-12-27", "2000-01-02"],
    ["2028-03-01", "2028-02-28", "2028-03-05"],
  ])("weekPeriodOf(%s) = %s … %s", (raw, from, to) => {
    inEveryZone(() => expect(weekPeriodOf(d(raw))).toEqual({ view: "week", from, to }));
  });

  it("monthOf", () => {
    expect(monthOf(d("2026-12-11"))).toBe("2026-12");
  });

  it("maxDate = hôm nay + 366", () => {
    expect(CALENDAR_MAX_AHEAD_DAYS).toBe(366);
    expect(calendarMaxDateOf(TODAY)).toBe("2027-12-12");
    expect(calendarMaxDateOf(d("2026-12-01"))).toBe("2027-12-02");
  });
});

describe("calendarPeriodOf (091 D-1, D-5, AC-15)", () => {
  it("không tham số → tháng của hôm nay", () => {
    expect(calendarPeriodOf({}, TODAY)).toEqual({ view: "month", from: "2026-12-01", to: "2026-12-31" });
  });

  it("tháng, tuần hợp lệ", () => {
    expect(calendarPeriodOf({ month: "2027-01" }, TODAY)).toEqual({ view: "month", from: "2027-01-01", to: "2027-01-31" });
    expect(calendarPeriodOf({ month: "2027-12" }, TODAY)).toEqual({ view: "month", from: "2027-12-01", to: "2027-12-31" });
    expect(calendarPeriodOf({ month: "2000-01" }, TODAY)).toEqual({ view: "month", from: "2000-01-01", to: "2000-01-31" });
    expect(calendarPeriodOf({ week: "2026-12-31" }, TODAY)).toEqual({ view: "week", from: "2026-12-28", to: "2027-01-03" });
    expect(calendarPeriodOf({ week: "2000-01-03" }, TODAY)).toEqual({ view: "week", from: "2000-01-03", to: "2000-01-09" });
    // Thứ Hai đúng maxDate − 6 … maxDate là Chủ Nhật 2027-12-12: tuần 06–12/12/2027 còn xem được, tuần sau thì không.
    expect(calendarPeriodOf({ week: "2027-12-12" }, TODAY)).toEqual({ view: "week", from: "2027-12-06", to: "2027-12-12" });
  });

  it.each([
    [{ month: "2026-13" }],
    [{ month: "1999-12" }],
    [{ month: "2028-01" }],
    [{ month: "2026-1" }],
    [{ month: "" }],
    [{ week: "2026-02-30" }],
    [{ week: "2000-01-01" }],
    [{ week: "2000-01-02" }],
    [{ week: "2027-12-13" }],
    [{ week: "2026-12-1" }],
    [{ week: "" }],
  ])("kỳ không hợp lệ %j → null", (q) => {
    expect(calendarPeriodOf(q, TODAY)).toBeNull();
  });

  it("biên maxDate theo from của kỳ", () => {
    const today = d("2026-12-01"); // maxDate 2027-12-02
    expect(calendarPeriodOf({ month: "2027-12" }, today)).not.toBeNull();
    expect(calendarPeriodOf({ week: "2027-12-05" }, today)).toEqual({ view: "week", from: "2027-11-29", to: "2027-12-05" });
    expect(calendarPeriodOf({ week: "2027-12-06" }, today)).toBeNull();
  });
});

describe("readableRangeOf (091 D-1, AC-15)", () => {
  const p = (view: "month" | "week", from: string, to: string): CalendarPeriod => ({ view, from: d(from), to: d(to) });

  it("kỳ đã qua → [from, to]; kỳ chứa hôm nay → [from, today]; kỳ tương lai → null", () => {
    expect(readableRangeOf(p("month", "2026-11-01", "2026-11-30"), TODAY)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(readableRangeOf(p("month", "2026-12-01", "2026-12-31"), TODAY)).toEqual({ from: "2026-12-01", to: "2026-12-11" });
    expect(readableRangeOf(p("week", "2026-12-07", "2026-12-13"), TODAY)).toEqual({ from: "2026-12-07", to: "2026-12-11" });
    expect(readableRangeOf(p("week", "2026-12-14", "2026-12-20"), TODAY)).toBeNull();
    expect(readableRangeOf(p("month", "2027-01-01", "2027-01-31"), TODAY)).toBeNull();
    expect(readableRangeOf(p("month", "2026-12-01", "2026-12-31"), d("2026-12-01"))).toEqual({ from: "2026-12-01", to: "2026-12-01" });
    expect(readableRangeOf(p("week", "2026-12-28", "2027-01-03"), d("2027-01-03"))).toEqual({ from: "2026-12-28", to: "2027-01-03" });
  });
});

describe("baseStatusOf, dayStatusOf (091 D-3, AC-15)", () => {
  it("ngưỡng 7 giờ", () => expect(SHORT_DAY_THRESHOLD_SECONDS).toBe(25_200));
  const cases: Array<[string, number | null, DayBaseStatus]> = [
    ["2026-12-05", 7200, "weekend"],
    ["2026-12-06", 0, "weekend"],
    ["2026-12-12", null, "weekend"],
    ["2026-12-14", null, "future"],
    ["2026-12-11", 0, "today"],
    ["2026-12-11", 30000, "today"],
    ["2026-12-10", 25199, "short"],
    ["2026-12-10", 0, "short"],
    ["2026-12-10", 25200, "ok"],
    ["2026-12-10", 27000, "ok"],
  ];
  it.each(cases)("%s, %j giây → %s", (date, seconds, want) => {
    expect(baseStatusOf(d(date), TODAY, seconds)).toBe(want);
  });

  it("ngày nghỉ thắng mọi trạng thái trừ T7/CN", () => {
    const all: DayBaseStatus[] = ["weekend", "future", "today", "short", "ok"];
    expect(all.map((s) => dayStatusOf(s, false))).toEqual(all);
    expect(all.map((s) => dayStatusOf(s, true))).toEqual(["weekend", "day_off", "day_off", "day_off", "day_off"]);
  });
});

describe("calendarOf (091 D-3, AC-15)", () => {
  /** DATA_CAL của spec, tổng theo ngày VN (đọc tới hôm nay). */
  const DEC_TOTALS = new Map<VnDate, number>(
    (
      [
        ["2026-12-01", 25200],
        ["2026-12-02", 25140],
        ["2026-12-05", 7200],
        ["2026-12-07", 28800],
        ["2026-12-08", 25200],
        ["2026-12-10", 27000],
        ["2026-12-11", 10800],
        ["2026-12-12", 1800], // tương lai: không bao giờ hiện
      ] as const
    ).map(([k, v]) => [d(k), v]),
  );
  const DEC = monthPeriodOf("2026-12")!;

  it("tháng 12/2026 như bảng 'Kết quả tháng 12/2026' của spec, mọi TZ", () => {
    inEveryZone(() => {
      const cal = calendarOf(DEC, TODAY, DEC_TOTALS, []);
      expect(cal.days).toHaveLength(31);
      expect(cal.totalSeconds).toBe(149_340);
      expect(cal.days.filter((x) => x.status === "short").map((x) => x.date)).toEqual(["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-09"]);
      expect(cal.days.slice(0, 11).map((x) => [x.date, x.status, x.totalSeconds])).toEqual([
        ["2026-12-01", "ok", 25200],
        ["2026-12-02", "short", 25140],
        ["2026-12-03", "short", 0],
        ["2026-12-04", "short", 0],
        ["2026-12-05", "weekend", 7200],
        ["2026-12-06", "weekend", 0],
        ["2026-12-07", "ok", 28800],
        ["2026-12-08", "ok", 25200],
        ["2026-12-09", "short", 0],
        ["2026-12-10", "ok", 27000],
        ["2026-12-11", "today", 10800],
      ]);
      expect(cal.days.slice(11).every((x) => x.totalSeconds === null && (x.status === "future" || x.status === "weekend"))).toBe(true);
      expect(cal.days.find((x) => x.date === "2026-12-12")).toEqual({ date: "2026-12-12", weekday: 6, totalSeconds: null, dayOff: false, baseStatus: "weekend", status: "weekend" });
      expect(cal.weeks).toEqual([
        { from: "2026-12-01", to: "2026-12-06", totalSeconds: 57_540 },
        { from: "2026-12-07", to: "2026-12-13", totalSeconds: 91_800 },
        { from: "2026-12-14", to: "2026-12-20", totalSeconds: null },
        { from: "2026-12-21", to: "2026-12-27", totalSeconds: null },
        { from: "2026-12-28", to: "2026-12-31", totalSeconds: null },
      ]);
    });
  });

  it("ngày nghỉ: baseStatus giữ, status day_off (trừ T7/CN); tổng không đổi", () => {
    const off = [d("2026-12-03"), d("2026-12-11"), d("2026-12-24"), d("2026-12-05")];
    const cal = calendarOf(DEC, TODAY, DEC_TOTALS, off);
    const by = (x: string) => cal.days.find((y) => y.date === x)!;
    expect(by("2026-12-03")).toMatchObject({ dayOff: true, baseStatus: "short", status: "day_off", totalSeconds: 0 });
    expect(by("2026-12-11")).toMatchObject({ dayOff: true, baseStatus: "today", status: "day_off" });
    expect(by("2026-12-24")).toMatchObject({ dayOff: true, baseStatus: "future", status: "day_off", totalSeconds: null });
    expect(by("2026-12-05")).toMatchObject({ dayOff: true, baseStatus: "weekend", status: "weekend" });
    expect(cal.totalSeconds).toBe(149_340);
    expect(cal.days.filter((x) => x.status === "short")).toHaveLength(3);
  });

  it("kỳ tuần vắt tháng: tuần 30/11–06/12 có 4 ngày thiếu, tổng 16h 59m", () => {
    const totals = new Map(DEC_TOTALS);
    totals.set(d("2026-11-30"), 3600);
    const cal = calendarOf(weekPeriodOf(d("2026-12-03")), TODAY, totals, []);
    expect(cal.days.map((x) => x.weekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(cal.weeks).toEqual([{ from: "2026-11-30", to: "2026-12-06", totalSeconds: 61_140 }]);
    expect(cal.totalSeconds).toBe(61_140);
    expect(cal.days.filter((x) => x.status === "short").map((x) => x.date)).toEqual(["2026-11-30", "2026-12-02", "2026-12-03", "2026-12-04"]);
  });

  it("kỳ toàn tương lai: mọi tổng null, ngày tương lai không lấy từ dayTotals", () => {
    const cal = calendarOf(monthPeriodOf("2027-01")!, TODAY, new Map([[d("2027-01-04"), 9999]]), [d("2027-01-01")]);
    expect(cal.totalSeconds).toBeNull();
    expect(cal.weeks.map((w) => w.totalSeconds)).toEqual([null, null, null, null, null]);
    expect(cal.weeks[0]).toEqual({ from: "2027-01-01", to: "2027-01-03", totalSeconds: null });
    expect(cal.days.every((x) => x.totalSeconds === null)).toBe(true);
    expect(cal.days[0]).toMatchObject({ date: "2027-01-01", weekday: 5, status: "day_off", baseStatus: "future" });
  });

  it("ngày ≤ hôm nay vắng trong dayTotals tính 0 (tháng 11: 21 ngày thiếu)", () => {
    const cal = calendarOf(monthPeriodOf("2026-11")!, TODAY, new Map([[d("2026-11-30"), 3600]]), []);
    expect(cal.totalSeconds).toBe(3600);
    expect(cal.days.filter((x) => x.status === "short")).toHaveLength(21);
    expect(cal.weeks[0]).toEqual({ from: "2026-11-01", to: "2026-11-01", totalSeconds: 0 });
  });
});
