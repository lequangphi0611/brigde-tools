import { afterEach, describe, expect, it } from "vitest";
import {
  calendarReadOf,
  dayOffSavedOf,
  parseWorklogCalendar,
  urlViewOf,
  worklogCalendarQueryKey,
  worklogCalendarUrl,
  type CalendarRead,
  type DayBaseStatus,
  type WorklogCalendarDto,
} from "./api.ts";
import {
  anchorOf,
  barPeriodOf,
  calendarBar,
  calendarErrorCopyOf,
  calendarPageView,
  calendarQueryOf,
  calendarRows,
  dayOffErrorText,
  dayStatusOf,
  ddmmyyyy,
  monthPeriodOf,
  periodLabel,
  shortCountOf,
  stepPeriod,
  urlPeriodOf,
  weekdayOf,
  weekFallbackOf,
  weekPeriodOf,
  withDayOff,
} from "./calendar-logic.ts";

const ORIGINAL_TZ = process.env.TZ;
afterEach(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

const TODAY = "2026-12-11";
const MAX = "2027-12-12";

/** Lịch tháng 12/2026 như response server với DATA_CAL của spec (mục AC). */
function decJson(): Record<string, unknown> {
  const past: Record<string, [number, DayBaseStatus]> = {
    "2026-12-01": [25200, "ok"],
    "2026-12-02": [25140, "short"],
    "2026-12-03": [0, "short"],
    "2026-12-04": [0, "short"],
    "2026-12-05": [7200, "weekend"],
    "2026-12-06": [0, "weekend"],
    "2026-12-07": [28800, "ok"],
    "2026-12-08": [25200, "ok"],
    "2026-12-09": [0, "short"],
    "2026-12-10": [27000, "ok"],
    "2026-12-11": [10800, "today"],
  };
  const days = Array.from({ length: 31 }, (_, i) => {
    const date = `2026-12-${String(i + 1).padStart(2, "0")}`;
    const weekday = ((i + 1) % 7) + 1; // 01/12/2026 là Thứ Ba
    const p = past[date];
    const base: DayBaseStatus = p?.[1] ?? (weekday >= 6 ? "weekend" : "future");
    return { date, weekday, totalSeconds: p?.[0] ?? null, dayOff: false, baseStatus: base, status: base };
  });
  return {
    view: "month",
    from: "2026-12-01",
    to: "2026-12-31",
    today: TODAY,
    maxDate: MAX,
    read: { readAt: "2026-12-11T03:00:00.000Z", readTime: "10:00" },
    totalSeconds: 149340,
    weeks: [
      { from: "2026-12-01", to: "2026-12-06", totalSeconds: 57540 },
      { from: "2026-12-07", to: "2026-12-13", totalSeconds: 91800 },
      { from: "2026-12-14", to: "2026-12-20", totalSeconds: null },
      { from: "2026-12-21", to: "2026-12-27", totalSeconds: null },
      { from: "2026-12-28", to: "2026-12-31", totalSeconds: null },
    ],
    days,
  };
}
const dec = (): WorklogCalendarDto => parseWorklogCalendar(decJson())!;

describe("AC-19 kỳ lịch bằng số học UTC trên chuỗi (không múi giờ trình duyệt)", () => {
  for (const tz of ["UTC", "Asia/Ho_Chi_Minh", "America/Los_Angeles", "Pacific/Kiritimati"]) {
    it(`TZ=${tz}: thứ, tháng 28–31 ngày, tuần vắt tháng/năm, nhãn kỳ`, () => {
      process.env.TZ = tz;
      expect(weekdayOf("2026-12-01")).toBe(2);
      expect(weekdayOf("2026-12-06")).toBe(7);
      expect(weekdayOf("2000-01-01")).toBe(6);
      expect(weekdayOf("2028-02-29")).toBe(2);
      expect(monthPeriodOf("2026-02")).toEqual({ view: "month", from: "2026-02-01", to: "2026-02-28" });
      expect(monthPeriodOf("2028-02")?.to).toBe("2028-02-29");
      expect(monthPeriodOf("2026-11")?.to).toBe("2026-11-30");
      expect(monthPeriodOf("2026-12")).toEqual({ view: "month", from: "2026-12-01", to: "2026-12-31" });
      expect(weekPeriodOf("2026-12-03")).toEqual({ view: "week", from: "2026-11-30", to: "2026-12-06" });
      expect(weekPeriodOf("2026-12-31")).toEqual({ view: "week", from: "2026-12-28", to: "2027-01-03" });
      expect(weekPeriodOf("2026-12-07")).toEqual({ view: "week", from: "2026-12-07", to: "2026-12-13" });
      expect(periodLabel(monthPeriodOf("2026-12")!)).toBe("Tháng 12/2026");
      expect(periodLabel(monthPeriodOf("2027-01")!)).toBe("Tháng 1/2027");
      expect(periodLabel(weekPeriodOf("2026-12-11"))).toBe("07/12 – 13/12/2026");
      expect(periodLabel(weekPeriodOf("2026-12-01"))).toBe("30/11 – 06/12/2026");
      expect(periodLabel(weekPeriodOf("2026-12-31"))).toBe("28/12/2026 – 03/01/2027");
    });
  }
  it("tháng sai dạng bị từ chối; tuần từ URL cần ngày có thật; week thắng month", () => {
    for (const bad of ["2026-1", "2026-00", "2026-13", "202612", "2026-12-01", ""]) expect(monthPeriodOf(bad), bad).toBeNull();
    expect(urlPeriodOf({})).toBeNull();
    expect(urlPeriodOf({ week: "2026-02-30" })).toBeNull();
    expect(urlPeriodOf({ month: "2026-12" })).toEqual({ view: "month", from: "2026-12-01", to: "2026-12-31" });
    expect(urlPeriodOf({ week: "2026-12-03" })).toEqual({ view: "week", from: "2026-11-30", to: "2026-12-06" });
    expect(urlPeriodOf({ month: "2026-12", week: "2026-12-03" })?.view).toBe("week");
  });
  it("kỳ trước/sau qua cuối năm", () => {
    expect(stepPeriod(monthPeriodOf("2026-12")!, 1)).toEqual(monthPeriodOf("2027-01"));
    expect(stepPeriod(monthPeriodOf("2027-01")!, -1)).toEqual(monthPeriodOf("2026-12"));
    expect(stepPeriod(weekPeriodOf("2026-12-11"), -1)).toEqual(weekPeriodOf("2026-11-30"));
    expect(stepPeriod(weekPeriodOf("2026-12-28"), 1)).toEqual({ view: "week", from: "2027-01-04", to: "2027-01-10" });
  });
  it("ngày neo khi đổi chế độ: hôm nay trong kỳ, to nếu kỳ đã qua, from nếu kỳ tương lai", () => {
    expect(anchorOf(monthPeriodOf("2026-12")!, TODAY)).toBe(TODAY);
    expect(anchorOf(weekPeriodOf("2026-12-01"), TODAY)).toBe("2026-12-06");
    expect(anchorOf(monthPeriodOf("2027-01")!, TODAY)).toBe("2027-01-01");
    expect(anchorOf(monthPeriodOf("2026-11")!, null)).toBe("2026-11-01");
  });
});

describe("AC-19 thanh kỳ (calendarBar)", () => {
  const known = (period = monthPeriodOf("2026-12")!) => ({ query: { month: "2026-12" }, period, today: TODAY, maxDate: MAX, reading: false });
  it("tháng chứa hôm nay: trước/sau bật có aria-label, Tháng này vô hiệu, Tuần → tuần chứa hôm nay", () => {
    const bar = calendarBar(known());
    expect(bar.label).toBe("Tháng 12/2026");
    expect(bar.text).toEqual({ prev: "Tháng trước", next: "Tháng sau", current: "Tháng này" });
    expect(bar.prev).toEqual({ enabled: true, search: { month: "2026-11" }, ariaLabel: "Tháng trước: Tháng 11/2026" });
    expect(bar.next).toEqual({ enabled: true, search: { month: "2027-01" }, ariaLabel: "Tháng sau: Tháng 1/2027" });
    expect(bar.current.enabled).toBe(false);
    expect(bar.viewMonth).toEqual({ pressed: true, enabled: true, search: null });
    expect(bar.viewWeek).toEqual({ pressed: false, enabled: true, search: { week: TODAY } });
  });
  it("tháng đã qua: Tháng này bỏ tham số; tháng chứa maxDate: Tháng sau vô hiệu, không aria-label", () => {
    const nov = calendarBar(known(monthPeriodOf("2026-11")!));
    expect(nov.current).toEqual({ enabled: true, search: {} });
    expect(nov.viewWeek.search).toEqual({ week: "2026-11-30" });
    const last = calendarBar(known(monthPeriodOf("2027-12")!));
    expect(last.next).toEqual({ enabled: false });
    expect(last.prev.enabled).toBe(true);
    const jan = calendarBar(known(monthPeriodOf("2027-01")!));
    expect(jan.prev).toMatchObject({ ariaLabel: "Tháng trước: Tháng 12/2026" });
    expect(jan.viewWeek.search).toEqual({ week: "2027-01-01" });
  });
  it("biên 01/01/2000: tháng 1/2000 và tuần 03/01/2000 không có kỳ trước", () => {
    expect(calendarBar(known(monthPeriodOf("2000-01")!)).prev).toEqual({ enabled: false });
    expect(calendarBar(known(weekPeriodOf("2000-01-03"))).prev).toEqual({ enabled: false });
    expect(calendarBar(known(weekPeriodOf("2000-01-10"))).prev.enabled).toBe(true);
  });
  it("tuần: nhãn, aria-label tuần trước/sau, Tuần này → ?week=<hôm nay>, Tháng → tháng của ngày neo", () => {
    const wk = calendarBar({ ...known(weekPeriodOf(TODAY)), query: { week: TODAY } });
    expect(wk.label).toBe("07/12 – 13/12/2026");
    expect(wk.text.current).toBe("Tuần này");
    expect(wk.prev).toEqual({ enabled: true, search: { week: "2026-11-30" }, ariaLabel: "Tuần trước: 30/11 – 06/12/2026" });
    expect(wk.next).toEqual({ enabled: true, search: { week: "2026-12-14" }, ariaLabel: "Tuần sau: 14/12 – 20/12/2026" });
    expect(wk.current.enabled).toBe(false);
    expect(wk.viewMonth).toEqual({ pressed: false, enabled: true, search: { month: "2026-12" } });
    const past = calendarBar({ ...known(weekPeriodOf("2026-12-03")), query: { week: "2026-12-03" } });
    expect(past.current).toEqual({ enabled: true, search: { week: TODAY } });
    expect(past.viewMonth.search).toEqual({ month: "2026-12" });
  });
  it("đang đọc hoặc chưa biết kỳ: mọi nút vô hiệu; nhãn từ URL, không có tham số thì \"Tháng này\"", () => {
    const loading = calendarBar({ query: {}, period: null, today: null, maxDate: null, reading: true });
    expect(loading.label).toBe("Tháng này");
    expect([loading.prev.enabled, loading.next.enabled, loading.current.enabled, loading.viewMonth.enabled, loading.viewWeek.enabled]).toEqual([false, false, false, false, false]);
    expect(loading.viewMonth.pressed).toBe(true);
    const refreshing = calendarBar({ ...known(), reading: true });
    expect(refreshing.label).toBe("Tháng 12/2026");
    expect([refreshing.prev.enabled, refreshing.next.enabled, refreshing.current.enabled, refreshing.viewMonth.enabled, refreshing.viewWeek.enabled]).toEqual([false, false, false, false, false]);
    const weekLoading = calendarBar({ query: { week: "2026-12-31" }, period: urlPeriodOf({ week: "2026-12-31" }), today: null, maxDate: null, reading: true });
    expect(weekLoading.label).toBe("28/12/2026 – 03/01/2027");
    expect(weekLoading.viewWeek.pressed).toBe(true);
  });
});

describe("AC-19 trạng thái trang, kỳ của thanh khi lỗi, link \"Xem theo tuần\"", () => {
  const failed = (kind: "too_many_issues" | "timeout" | "http429", today: string | null = TODAY): CalendarRead => ({
    kind: "failed",
    failure: kind === "too_many_issues" ? { kind } : kind === "timeout" ? { kind: "unreachable", reason: "timeout" } : { kind: "http", status: 429 },
    today,
    maxDate: today === null ? null : MAX,
  });
  it("loading / ready (+ Làm mới giữ lịch) / Thử lại → loading / lỗi / kết nối / kỳ sai", () => {
    expect(calendarPageView(undefined, true).state).toBe("loading");
    const ok: CalendarRead = { kind: "ok", calendar: dec() };
    expect(calendarPageView(ok, false)).toMatchObject({ state: "ready", refreshing: false, today: TODAY, maxDate: MAX });
    expect(calendarPageView(ok, true)).toMatchObject({ state: "ready", refreshing: true });
    expect(calendarPageView(failed("http429"), true).state).toBe("loading");
    expect(calendarPageView(failed("http429"), false)).toMatchObject({ state: "error", today: TODAY, failure: { kind: "http", status: 429 } });
    expect(calendarPageView({ kind: "connection", reason: "needs_reentry" }, false).state).toBe("needs_reentry");
    expect(calendarPageView({ kind: "invalid_period", today: TODAY, maxDate: MAX }, false)).toMatchObject({ state: "invalid_period", maxDate: MAX });
  });
  it("kỳ của thanh khi lỗi: từ URL; URL không tham số thì tháng của today (422); chưa biết today thì null", () => {
    const err = calendarPageView(failed("http429"), false);
    expect(barPeriodOf({ month: "2026-12" }, err)).toEqual(monthPeriodOf("2026-12"));
    expect(barPeriodOf({}, err)).toEqual(monthPeriodOf("2026-12"));
    expect(barPeriodOf({ week: TODAY }, err)).toEqual(weekPeriodOf(TODAY));
    expect(barPeriodOf({}, calendarPageView(failed("http429", null), false))).toBeNull();
    expect(barPeriodOf({ month: "2026-12" }, calendarPageView({ kind: "ok", calendar: dec() }, false))).toEqual(monthPeriodOf("2026-12"));
  });
  it("Xem theo tuần: chỉ chế độ Tháng với too_many_issues hoặc timeout, tới ?week=min(to, today)", () => {
    const dp = monthPeriodOf("2026-12");
    expect(weekFallbackOf({ month: "2026-12" }, { kind: "too_many_issues" }, dp, TODAY)).toEqual({ week: TODAY });
    expect(weekFallbackOf({}, { kind: "unreachable", reason: "timeout" }, dp, TODAY)).toEqual({ week: TODAY });
    expect(weekFallbackOf({ month: "2026-11" }, { kind: "too_many_issues" }, monthPeriodOf("2026-11"), TODAY)).toEqual({ week: "2026-11-30" });
    expect(weekFallbackOf({ month: "2026-12" }, { kind: "http", status: 429 }, dp, TODAY)).toBeNull();
    expect(weekFallbackOf({ month: "2026-12" }, { kind: "unreachable", reason: "dns" }, dp, TODAY)).toBeNull();
    expect(weekFallbackOf({ week: TODAY }, { kind: "too_many_issues" }, weekPeriodOf(TODAY), TODAY)).toBeNull();
    expect(weekFallbackOf({ month: "2026-12" }, { kind: "too_many_issues" }, dp, null)).toBeNull();
  });
  it("câu lỗi: too_many_issues nói \"trong kỳ này\"; còn lại như 090", () => {
    expect(calendarErrorCopyOf({ kind: "too_many_issues" })).toEqual({
      title: "Quá nhiều ticket để đọc",
      body: "Bạn có worklog trên hơn 50 ticket trong kỳ này (kể cả một ngày trước và sau), vượt giới hạn app đọc một lần. Báo admin.",
    });
    expect(calendarErrorCopyOf({ kind: "http", status: 429 })).toEqual({ title: "Jira đang giới hạn số yêu cầu (429)", body: "Đợi ít phút rồi thử lại." });
    expect(calendarErrorCopyOf({ kind: "unreachable", reason: "timeout" }).title).toBe("Không kết nối được tới Jira");
  });
});

describe("AC-19 ngày nghỉ ở web: dayStatusOf, đếm ngày thiếu, sửa dữ liệu đang hiện", () => {
  it("dayStatusOf khớp bảng D-3 cho mọi baseStatus × dayOff", () => {
    const bases: DayBaseStatus[] = ["weekend", "future", "today", "short", "ok"];
    for (const b of bases) {
      expect(dayStatusOf(b, false), b).toBe(b);
      expect(dayStatusOf(b, true), b).toBe(b === "weekend" ? "weekend" : "day_off");
    }
  });
  it("Nghỉ 04/12: chỉ ngày đó đổi, 4 → 3 ngày thiếu, tổng/tuần/read giữ; Bỏ nghỉ về Thiếu (baseStatus không đổi)", () => {
    const before = dec();
    expect(shortCountOf(before)).toBe(4);
    const off = withDayOff(before, "2026-12-04", true);
    expect(off.days.find((d) => d.date === "2026-12-04")).toMatchObject({ dayOff: true, baseStatus: "short", status: "day_off", totalSeconds: 0 });
    expect(shortCountOf(off)).toBe(3);
    expect({ total: off.totalSeconds, weeks: off.weeks, read: off.read }).toEqual({ total: before.totalSeconds, weeks: before.weeks, read: before.read });
    expect(off.days.filter((d, i) => d !== before.days[i]).map((d) => d.date)).toEqual(["2026-12-04"]);
    const back = withDayOff(off, "2026-12-04", false);
    expect(back.days.find((d) => d.date === "2026-12-04")).toMatchObject({ dayOff: false, status: "short" });
    expect(shortCountOf(back)).toBe(4);
    expect(withDayOff(before, "2026-12-01", true).days[0]).toMatchObject({ status: "day_off", totalSeconds: 25200 });
    expect(withDayOff(before, TODAY, true).days[10]).toMatchObject({ status: "day_off" });
    expect(withDayOff(before, "2027-01-04", true)).toBe(before);
  });
  it("câu lỗi lưu theo hướng định lưu", () => {
    expect(dayOffErrorText("2026-12-03", true)).toBe("Không lưu được ngày nghỉ Thứ Năm, 03/12/2026. Bấm lại; nếu vẫn lỗi, kiểm tra app còn chạy.");
    expect(dayOffErrorText("2026-12-03", false)).toBe("Không bỏ được ngày nghỉ Thứ Năm, 03/12/2026. Bấm lại; nếu vẫn lỗi, kiểm tra app còn chạy.");
  });
});

describe("AC-19 lưới (calendarRows)", () => {
  it("tháng 12/2026: 5 hàng theo weeks của DTO, ô ngoài tháng trống, 31 ô ngày, 23 nút Đánh dấu nghỉ", () => {
    const rows = calendarRows(dec());
    expect(rows.map((r) => r.from)).toEqual(["2026-12-01", "2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
    expect(rows[0]!.cells.map((c) => `${c.kind}:${c.date}`)[0]).toBe("out:2026-11-30");
    expect(rows[4]!.cells.filter((c) => c.kind === "out").map((c) => c.date)).toEqual(["2027-01-01", "2027-01-02", "2027-01-03"]);
    const days = rows.flatMap((r) => r.cells).filter((c) => c.kind === "day");
    expect(days).toHaveLength(31);
    expect(days.filter((c) => c.kind === "day" && c.toggle !== null)).toHaveLength(23);
    expect(rows.map((r) => r.totalText)).toEqual(["15h 59m", "25h 30m", null, null, null]);
  });
  it("ô: số ngày, tổng, nhãn, link (chỉ ≤ hôm nay), nút Đánh dấu nghỉ (chỉ T2–T6)", () => {
    const cells = new Map(calendarRows(dec()).flatMap((r) => r.cells).map((c) => [c.date, c]));
    expect(cells.get("2026-12-02")).toMatchObject({
      dayNumber: "02",
      totalText: "6h 59m",
      statusLabel: "Thiếu",
      link: { date: "2026-12-02", ariaLabel: "Thứ Tư, 02/12/2026, 6h 59m, Thiếu" },
      toggle: { text: "Đánh dấu nghỉ", ariaLabel: "Đánh dấu nghỉ: Thứ Tư, 02/12/2026" },
    });
    expect(cells.get("2026-12-01")).toMatchObject({ dayNumber: "01/12", statusLabel: "Đủ" });
    expect(cells.get("2026-12-05")).toMatchObject({ statusLabel: "Cuối tuần", toggle: null, totalText: "2h" });
    expect(cells.get(TODAY)).toMatchObject({ statusLabel: "Hôm nay", totalText: "3h" });
    expect(cells.get("2026-12-12")).toMatchObject({ status: "weekend", statusLabel: null, link: null, totalText: null, toggle: null });
    expect(cells.get("2026-12-14")).toMatchObject({ status: "future", statusLabel: null, link: null, totalText: null, toggle: { text: "Đánh dấu nghỉ" } });
    const off = new Map(calendarRows(withDayOff(withDayOff(dec(), "2026-12-04", true), "2026-12-14", true)).flatMap((r) => r.cells).map((c) => [c.date, c]));
    expect(off.get("2026-12-04")).toMatchObject({ statusLabel: "Nghỉ", link: { ariaLabel: "Thứ Sáu, 04/12/2026, 0h, Nghỉ" }, toggle: { text: "Bỏ nghỉ", ariaLabel: "Bỏ nghỉ: Thứ Sáu, 04/12/2026" } });
    expect(off.get("2026-12-14")).toMatchObject({ statusLabel: "Nghỉ", link: null, totalText: null });
  });
  it("nút Đánh dấu nghỉ chỉ tới maxDate (sau đó server trả 400)", () => {
    const cells = new Map(calendarRows({ ...dec(), maxDate: "2026-12-15" }).flatMap((r) => r.cells).map((c) => [c.date, c]));
    expect(cells.get("2026-12-15")).toMatchObject({ toggle: { text: "Đánh dấu nghỉ" } });
    expect(cells.get("2026-12-16")).toMatchObject({ status: "future", toggle: null });
    expect(cells.get("2026-12-31")).toMatchObject({ toggle: null });
  });
  it("tuần: một hàng 7 ô, ô đầu hàng DD/MM", () => {
    const json = decJson();
    const days = (json.days as Array<Record<string, unknown>>).slice(6, 13);
    const week = parseWorklogCalendar({ ...json, view: "week", from: "2026-12-07", to: "2026-12-13", totalSeconds: 91800, weeks: [{ from: "2026-12-07", to: "2026-12-13", totalSeconds: 91800 }], days })!;
    const [row] = calendarRows(week);
    expect(row!.cells.map((c) => (c.kind === "day" ? c.dayNumber : "-"))).toEqual(["07/12", "08", "09", "10", "11", "12", "13"]);
  });
});

describe("api: URL, key, ánh xạ phản hồi", () => {
  it("URL và key giữ tham số nguyên văn; chế độ theo URL", () => {
    expect(worklogCalendarUrl({})).toBe("/api/worklog-assistant/calendar");
    expect(worklogCalendarUrl({ month: "2026-12" })).toBe("/api/worklog-assistant/calendar?month=2026-12");
    expect(worklogCalendarUrl({ week: "2026-02-30" })).toBe("/api/worklog-assistant/calendar?week=2026-02-30");
    expect(worklogCalendarUrl({ month: "a&b" })).toBe("/api/worklog-assistant/calendar?month=a%26b");
    expect(worklogCalendarQueryKey({})).toEqual(["worklog-assistant", "calendar", "current", "month"]);
    expect(worklogCalendarQueryKey({ week: "2026-12-11" })).toEqual(["worklog-assistant", "calendar", "2026-12-11", "week"]);
    expect(urlViewOf({ month: "2026-12" })).toBe("month");
    expect(calendarQueryOf({ month: 202612 as unknown as string })).toEqual({ month: "202612" });
    expect(calendarQueryOf({})).toEqual({});
  });
  it("200 / 400 invalid_period / 409 / 422 (today, maxDate; unauthorized → cần nhập lại) / lạ → app_error", () => {
    expect(calendarReadOf({ status: 200, json: decJson() })).toMatchObject({ kind: "ok", calendar: { totalSeconds: 149340 } });
    expect(calendarReadOf({ status: 200, json: { ...decJson(), days: [{ date: "x" }] } })).toMatchObject({ kind: "failed", failure: { kind: "app_error" } });
    expect(calendarReadOf({ status: 200, json: { ...decJson(), read: null, totalSeconds: null } })).toMatchObject({ kind: "ok", calendar: { read: null } });
    expect(calendarReadOf({ status: 400, json: { error: "invalid_period", today: TODAY, maxDate: MAX } })).toEqual({ kind: "invalid_period", today: TODAY, maxDate: MAX });
    expect(calendarReadOf({ status: 400, json: { error: "invalid_input" } })).toMatchObject({ failure: { kind: "app_error" } });
    expect(calendarReadOf({ status: 409, json: { error: "jira_url_not_set" } })).toEqual({ kind: "connection", reason: "unset" });
    expect(calendarReadOf({ status: 409, json: { error: "not_connected" } })).toEqual({ kind: "connection", reason: "not_connected" });
    const r422 = (read: unknown) => calendarReadOf({ status: 422, json: { error: "jira_read_failed", read, today: TODAY, maxDate: MAX } });
    expect(r422({ kind: "too_many_issues" })).toEqual({ kind: "failed", failure: { kind: "too_many_issues" }, today: TODAY, maxDate: MAX });
    expect(r422({ kind: "unreachable", reason: "timeout" })).toMatchObject({ failure: { kind: "unreachable", reason: "timeout" } });
    expect(r422({ kind: "unauthorized" })).toEqual({ kind: "connection", reason: "needs_reentry" });
    expect(calendarReadOf({ status: 422, json: { error: "jira_read_failed", read: { kind: "http", status: 429 } } })).toEqual({
      kind: "failed",
      failure: { kind: "http", status: 429 },
      today: null,
      maxDate: null,
    });
    expect(calendarReadOf(null)).toMatchObject({ failure: { kind: "app_error" } });
    expect(calendarReadOf({ status: 500, json: null })).toMatchObject({ failure: { kind: "app_error" } });
  });
  it("phản hồi lưu ngày nghỉ", () => {
    expect(dayOffSavedOf({ status: 200, json: { date: "2026-12-04", dayOff: true } })).toEqual({ date: "2026-12-04", dayOff: true });
    expect(dayOffSavedOf({ status: 400, json: { error: "not_a_workday" } })).toBeNull();
    expect(dayOffSavedOf(null)).toBeNull();
    expect(ddmmyyyy(MAX)).toBe("12/12/2027");
  });
});

describe("102 AC-13 Notice kết nối trang lịch theo Loại Jira", () => {
  it("not_connected: Cloud nói email và API token; loại chưa có → câu Server; lý do khác giữ nguyên", async () => {
    const { calendarConnectionNoticeOf } = await import("./calendar-logic.ts");
    const { copy } = await import("./calendar-copy.ts");
    expect(calendarConnectionNoticeOf("not_connected", "cloud")).toEqual({
      title: copy.connection.not_connected.title,
      body: "Kết nối Jira bằng email và API token Atlassian của chính bạn để xem lịch worklog.",
    });
    expect(calendarConnectionNoticeOf("not_connected", undefined)).toEqual({ title: copy.connection.not_connected.title, body: copy.connection.not_connected.body });
    expect(calendarConnectionNoticeOf("unset", "cloud")).toEqual({ title: copy.connection.unset.title, body: copy.connection.unset.body });
  });
});
