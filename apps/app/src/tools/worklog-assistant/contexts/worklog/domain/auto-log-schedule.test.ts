import { describe, expect, it } from "vitest";
import { autoLogAtOf, autoLogDueOf, autoLogScheduleOf, DEFAULT_AUTO_LOG_DAYS, isAutoLogPassed, nextAutoLogOf, type AutoLogDay, type AutoLogSchedule, type AutoLogWhen } from "./auto-log-schedule.ts";
import type { ReminderTime } from "./reminder-time.ts";
import type { VnDate } from "./vn-date.ts";
import type { VnWeekday } from "./worklog-calendar.ts";

const D = (s: string) => s as VnDate;
const off = (...dates: string[]) => new Set(dates.map(D));
const day = (weekday: number, time: string, when: AutoLogWhen): AutoLogDay => ({ weekday: weekday as VnWeekday, time: time as ReminderTime, when });
const on = (days: readonly AutoLogDay[]): AutoLogSchedule => ({ enabled: true, days, thresholdMinutes: 360 });
const everyDay = on([1, 2, 3, 4, 5, 6, 7].map((w) => day(w, "10:00", "next_workday")));
/** Giờ VN → ISO UTC. */
const vn = (date: string, time: string) => new Date(`${date}T${time}:00+07:00`);

describe("autoLogAtOf (205 AC-3): ngày làm việc kế tiếp", () => {
  it.each([
    ["T3 29/12", "2026-12-29", off(), vn("2026-12-30", "10:00")],
    ["T6 25/12", "2026-12-25", off(), vn("2026-12-28", "10:00")],
    ["T6 25/12, nghỉ T2 28/12", "2026-12-25", off("2026-12-28"), vn("2026-12-29", "10:00")],
    ["T7 26/12", "2026-12-26", off(), vn("2026-12-28", "10:00")],
    ["nghỉ cả tuần sau và T2 tuần kế", "2026-12-25", off("2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-04"), vn("2027-01-05", "10:00")],
    ["chính ngày nháp là ngày nghỉ: vẫn có hẹn", "2026-12-29", off("2026-12-29"), vn("2026-12-30", "10:00")],
  ])("%s", (_name, date, daysOff, at) => {
    expect(autoLogAtOf(D(date), everyDay, daysOff)).toEqual(at);
  });

  it("cùng ngày: đúng ngày của nháp, không xét ngày nghỉ", () => {
    const thursday = on([day(4, "18:00", "same_day")]);
    expect(autoLogAtOf(D("2026-12-31"), thursday, off("2026-12-31"))).toEqual(vn("2026-12-31", "18:00"));
  });

  it("thứ không đặt giờ, hoặc lịch tắt → null", () => {
    expect(autoLogAtOf(D("2026-12-26"), on(DEFAULT_AUTO_LOG_DAYS), off())).toBeNull();
    expect(autoLogAtOf(D("2026-12-29"), { ...everyDay, enabled: false }, off())).toBeNull();
  });

  it("AC-10: đúng giờ hẹn là đã qua", () => {
    const at = vn("2026-12-30", "10:00");
    expect(isAutoLogPassed(at, new Date(at.getTime() - 1))).toBe(false);
    expect(isAutoLogPassed(at, at)).toBe(true);
  });
});

describe("autoLogScheduleOf (205 AC-2, AC-4)", () => {
  const days = [{ weekday: 4 as const, time: "18:00", when: "same_day" as const }, { weekday: 1 as const, time: "10:00", when: "next_workday" as const }];

  it("hợp lệ: sắp theo thứ; ngưỡng nhận cả hai biên", () => {
    for (const thresholdMinutes of [30, 720]) {
      expect(autoLogScheduleOf({ days, thresholdMinutes })).toEqual({ ok: true, schedule: { days: [day(1, "10:00", "next_workday"), day(4, "18:00", "same_day")], thresholdMinutes } });
    }
  });

  it("giờ sai, trùng thứ, không thứ nào, ngưỡng ngoài khoảng hay lẻ", () => {
    expect(autoLogScheduleOf({ days: [{ ...days[0]!, time: "24:00" }], thresholdMinutes: 360 })).toEqual({ ok: false, error: "invalid_time", weekday: 4 });
    expect(autoLogScheduleOf({ days: [days[0]!, days[0]!], thresholdMinutes: 360 })).toEqual({ ok: false, error: "duplicate_weekday", weekday: 4 });
    expect(autoLogScheduleOf({ days: [], thresholdMinutes: 360 })).toEqual({ ok: false, error: "no_days" });
    for (const thresholdMinutes of [29, 721, 360.5, Number.NaN]) expect(autoLogScheduleOf({ days, thresholdMinutes })).toEqual({ ok: false, error: "invalid_threshold", min: 30, max: 720 });
  });
});

describe("nextAutoLogOf (205 AC-2)", () => {
  const schedule = on([...DEFAULT_AUTO_LOG_DAYS.filter((d) => d.weekday !== 4), day(4, "18:00", "same_day")]);

  it("lúc 14:00 T3 29/12: 10:00 T4 cho nháp 29/12", () => {
    expect(nextAutoLogOf(schedule, off(), vn("2026-12-29", "14:00"))).toEqual({ at: vn("2026-12-30", "10:00"), dates: ["2026-12-29"] });
  });

  it("đúng 10:00 thì lần đó đã tới, chuyển sang lần sau; T4 log T5 10:00, T5 cùng ngày 18:00", () => {
    expect(nextAutoLogOf(schedule, off(), vn("2026-12-30", "10:00"))).toEqual({ at: vn("2026-12-31", "10:00"), dates: ["2026-12-30"] });
    expect(nextAutoLogOf(schedule, off(), vn("2026-12-31", "10:00"))).toEqual({ at: vn("2026-12-31", "18:00"), dates: ["2026-12-31"] });
  });

  it("nhiều ngày nháp cùng một giờ hẹn thì trả đủ, kể cả ngày trước chuỗi nghỉ", () => {
    expect(nextAutoLogOf(everyDay, off(), vn("2026-12-28", "09:00"))).toEqual({ at: vn("2026-12-28", "10:00"), dates: ["2026-12-25", "2026-12-26", "2026-12-27"] });
    expect(nextAutoLogOf(everyDay, off("2026-12-28", "2026-12-29"), vn("2026-12-29", "09:00"))).toEqual({ at: vn("2026-12-30", "10:00"), dates: ["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29"] });
  });

  it("ngày nháp sau mà giờ hẹn sớm hơn hoặc trùng", () => {
    const mixed = (time: string) => on([day(2, "10:00", "next_workday"), day(3, time, "same_day")]);
    const now = vn("2026-12-29", "14:00");
    expect(nextAutoLogOf(mixed("09:00"), off(), now)).toEqual({ at: vn("2026-12-30", "09:00"), dates: ["2026-12-30"] });
    expect(nextAutoLogOf(mixed("10:00"), off(), now)).toEqual({ at: vn("2026-12-30", "10:00"), dates: ["2026-12-29", "2026-12-30"] });
  });

  it("chỉ hẹn một thứ: tìm tới tuần sau; tắt → null", () => {
    expect(nextAutoLogOf(on([day(1, "08:00", "same_day")]), off(), vn("2026-12-29", "14:00"))).toEqual({ at: vn("2027-01-04", "08:00"), dates: ["2027-01-04"] });
    expect(nextAutoLogOf({ ...schedule, enabled: false }, off(), vn("2026-12-29", "14:00"))).toBeNull();
  });
});

describe("autoLogDueOf (206, ADR-0077 mục 4): ngày tới giờ trong (mốc, bây giờ]", () => {
  const due = (after: Date, until: Date, daysOff = off(), schedule = everyDay) => autoLogDueOf(schedule, daysOff, after, until).map((d) => d.date);

  it("mốc không tính, bây giờ có tính; nhiều ngày cùng giờ hẹn thì từ cũ tới mới", () => {
    expect(due(vn("2026-12-28", "09:00"), vn("2026-12-28", "09:59"))).toEqual([]);
    expect(due(vn("2026-12-28", "09:59"), vn("2026-12-28", "10:00"))).toEqual(["2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(due(vn("2026-12-28", "10:00"), vn("2026-12-28", "23:00"))).toEqual([]);
  });

  it("app tắt vài ngày: đủ mọi ngày đã lỡ, kể cả qua chuỗi nghỉ dài; bây giờ trước mốc hoặc lịch tắt thì không gì", () => {
    expect(due(vn("2026-12-28", "11:00"), vn("2026-12-31", "12:00"))).toEqual(["2026-12-28", "2026-12-29", "2026-12-30"]);
    expect(due(vn("2026-12-30", "11:00"), vn("2027-01-05", "10:00"), off("2026-12-31", "2027-01-01", "2027-01-04"))).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04"]);
    expect(due(vn("2026-12-29", "10:00"), vn("2026-12-28", "10:00"))).toEqual([]);
    expect(due(vn("2026-12-28", "09:00"), vn("2026-12-31", "10:00"), off(), { ...everyDay, enabled: false })).toEqual([]);
  });
});

describe("nextAutoLogOf bỏ ngày đã xét (206)", () => {
  it("ngày đã có lần chạy thì không hứa nữa", () => {
    expect(nextAutoLogOf(everyDay, off(), vn("2026-12-28", "09:00"), off("2026-12-25", "2026-12-26"))).toEqual({ at: vn("2026-12-28", "10:00"), dates: ["2026-12-27"] });
  });
});
