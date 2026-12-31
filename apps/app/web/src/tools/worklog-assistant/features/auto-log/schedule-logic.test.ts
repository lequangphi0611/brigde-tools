import { describe, expect, it } from "vitest";
import type { AutoLogDay, AutoLogScheduleDto } from "./api.ts";
import {
  addException,
  changeException,
  changeOfForm,
  dayListText,
  daysOfForm,
  formOf,
  freeDay,
  reminderWarnings,
  settingsStateOf,
  summaryText,
  thresholdOf,
  toggleDay,
} from "./schedule-logic.ts";

const week: AutoLogDay[] = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, time: "10:00", when: "next_workday" }));
const withThursday = week.map((d) => (d.weekday === 4 ? { weekday: 4, time: "18:00", when: "same_day" as const } : d));

describe("form giờ tự log (205 AC-2)", () => {
  it("dựng từ days: nhóm đông nhất là giờ chung, còn lại là Riêng; gửi lại đúng như đã lưu", () => {
    const form = formOf(withThursday, 360);
    expect(form).toMatchObject({ time: "10:00", when: "next_workday", threshold: "6h", selected: [1, 2, 3, 4, 5] });
    expect(form.exceptions).toEqual([{ key: 4, weekday: 4, time: "18:00", when: "same_day" }]);
    expect(daysOfForm(form)).toEqual(withThursday);
  });

  it("bằng số thì nhóm có thứ sớm nhất là giờ chung", () => {
    const days: AutoLogDay[] = [{ weekday: 2, time: "09:00", when: "same_day" }, { weekday: 5, time: "17:00", when: "same_day" }];
    expect(formOf(days, 60).time).toBe("09:00");
  });

  it("thêm giờ riêng, đổi thứ, bỏ chọn thứ thì giờ riêng của nó đi theo", () => {
    let form = addException(formOf(week, 360));
    expect(form.exceptions).toMatchObject([{ weekday: 1, time: "10:00", when: "next_workday" }]);
    const key = form.exceptions[0]!.key;
    form = changeException(form, 1, { weekday: 6 });
    expect(form.selected).toEqual([1, 2, 3, 4, 5, 6]);
    expect(form.exceptions[0]).toMatchObject({ weekday: 6, key });
    form = toggleDay(form, 6);
    expect(form.exceptions).toEqual([]);
    expect(form.selected).toEqual([1, 2, 3, 4, 5]);
  });

  it("giờ riêng chỉ lấy thứ đang chọn chưa có giờ riêng; hết thì không tự bật thêm thứ", () => {
    let form = formOf(week, 360);
    for (let i = 0; i < 5; i += 1) form = addException(form);
    expect(form.exceptions.map((e) => e.weekday)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(form.exceptions.map((e) => e.key)).size).toBe(5);
    expect(freeDay(form)).toBeUndefined();
    expect(addException(form)).toEqual(form);
    expect(daysOfForm(form).every((d) => !("key" in d))).toBe(true);
  });

  it("ngưỡng từ 30m tới 12h; ngoài khoảng, không thứ nào hay giờ trống thì chưa gửi được", () => {
    expect(["30m", "12h", "0h30", "6h"].map(thresholdOf)).toEqual([30, 720, 30, 360]);
    expect(["13h", "15m", "", "abc"].map(thresholdOf)).toEqual([null, null, null, null]);
    const form = formOf(week, 360);
    expect(changeOfForm(form)).toEqual({ days: week, thresholdMinutes: 360 });
    expect(changeOfForm({ ...form, threshold: "13h" })).toBeNull();
    expect(changeOfForm({ ...form, selected: [] })).toBeNull();
    expect(changeOfForm({ ...form, time: "" })).toBeNull();
  });
});

describe("câu tóm tắt và giờ nhắc (205 AC-1, AC-2, AC-6)", () => {
  it("dãy thứ", () => {
    expect(dayListText([1, 2, 3, 4, 5])).toBe("T2 tới T6");
    expect(dayListText([1, 2, 4, 6, 7])).toBe("T2, T3, T5, T7, CN");
  });

  it("tóm tắt và câu trên lời đồng ý", () => {
    const schedule = { days: week, thresholdMinutes: 360 };
    expect(summaryText(schedule)).toBe("T2 tới T6, lúc 10:00 ngày làm việc kế tiếp, đủ 6h.");
    expect(summaryText(schedule, "consent")).toBe("T2 tới T6, lúc 10:00 ngày làm việc kế tiếp, khi ngày đủ 6h");
    expect(summaryText({ ...schedule, days: withThursday })).toBe("T2 tới T6, lúc 10:00 ngày làm việc kế tiếp, đủ 6h. T5: 18:00 cùng ngày.");
    expect(summaryText({ ...schedule, days: withThursday }, "consent")).toBe("T2 tới T6, lúc 10:00 ngày làm việc kế tiếp, khi ngày đủ 6h. T5: 18:00 cùng ngày.");
  });

  it("chỉ thứ cùng ngày có giờ không sau giờ nhắc sớm nhất mới báo", () => {
    const at = (time: string) => formOf(withThursday.map((d) => (d.weekday === 4 ? { ...d, time } : d)), 360);
    const times = ["19:00", "17:30"];
    expect(reminderWarnings(at("17:00"), times)).toEqual(["T5 tự log trước giờ nhắc 17:30."]);
    expect(reminderWarnings(at("17:30"), times)).toEqual(["T5 tự log đúng giờ nhắc 17:30."]);
    expect(reminderWarnings(at("18:00"), times)).toEqual([]);
    expect(reminderWarnings(formOf(week, 360), times)).toEqual([]);
    expect(reminderWarnings(at("17:00"), [])).toEqual([]);
  });
});

describe("trạng thái khối cài đặt (205 AC-5, AC-12)", () => {
  const base: AutoLogScheduleDto = {
    today: "2026-12-29",
    now: "2026-12-29T07:00:00Z",
    enabled: false,
    everEnabled: false,
    days: week,
    thresholdMinutes: 360,
    connection: "connected",
    next: null,
    hintAvailable: false,
  };

  it("theo kết nối, lịch và đang sửa", () => {
    expect(settingsStateOf(undefined, false, false)).toBe("loading");
    expect(settingsStateOf(undefined, true, false)).toBe("load_error");
    expect(settingsStateOf(base, false, false)).toBe("first");
    expect(settingsStateOf({ ...base, connection: "not_connected" }, false, false)).toBe("not_connected");
    expect(settingsStateOf({ ...base, everEnabled: true }, false, false)).toBe("off");
    const on = { ...base, everEnabled: true, enabled: true };
    expect(settingsStateOf(on, false, false)).toBe("on");
    expect(settingsStateOf(on, false, true)).toBe("dirty");
    expect(settingsStateOf({ ...on, connection: "needs_reentry" }, false, false)).toBe("connection_lost");
  });
});
