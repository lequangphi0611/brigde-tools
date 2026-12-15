import { describe, expect, it } from "vitest";
import { dayBar, dayParamOf, pickedDay } from "./day-bar-logic.ts";

const TODAY = "2026-12-11";

describe("AC-3, AC-4 thanh ngày khi biết kết quả (ready/empty)", () => {
  it("hôm nay: nhãn + Hôm nay, Ngày sau và Hôm nay vô hiệu, ô chọn ngày max = today", () => {
    expect(dayBar({ urlDate: undefined, known: { date: TODAY, today: TODAY }, reading: false })).toEqual({
      label: "Thứ Sáu, 11/12/2026",
      isToday: true,
      prev: { enabled: true, date: "2026-12-10", ariaLabel: "Ngày trước: Thứ Năm, 10/12/2026" },
      next: { enabled: false },
      today: { enabled: false },
      picker: { enabled: true, value: TODAY, max: TODAY },
      calendarMonth: "2026-12",
      chatDate: TODAY,
    });
  });
  it("ngày trước hôm nay: ba nút bật, aria-label đầy đủ", () => {
    expect(dayBar({ urlDate: "2026-12-01", known: { date: "2026-12-01", today: TODAY }, reading: false })).toEqual({
      label: "Thứ Ba, 01/12/2026",
      isToday: false,
      prev: { enabled: true, date: "2026-11-30", ariaLabel: "Ngày trước: Thứ Hai, 30/11/2026" },
      next: { enabled: true, date: "2026-12-02", ariaLabel: "Ngày sau: Thứ Tư, 02/12/2026" },
      today: { enabled: true },
      picker: { enabled: true, value: "2026-12-01", max: TODAY },
      calendarMonth: "2026-12",
      chatDate: "2026-12-01",
    });
  });
  it("hôm nay theo server dù URL có ?date= trùng hôm nay; nửa đêm VN đổi today", () => {
    const bar = dayBar({ urlDate: TODAY, known: { date: TODAY, today: TODAY }, reading: false });
    expect(bar.isToday).toBe(true);
    expect(bar.next.enabled).toBe(false);
    const after = dayBar({ urlDate: undefined, known: { date: "2026-12-12", today: "2026-12-12" }, reading: false });
    expect(after.label).toBe("Thứ Bảy, 12/12/2026");
    expect(after.isToday).toBe(true);
    expect(after.picker.max).toBe("2026-12-12");
  });
  it("Ngày trước vô hiệu ở 01/01/2000", () => {
    expect(dayBar({ urlDate: "2000-01-01", known: { date: "2000-01-01", today: TODAY }, reading: false }).prev).toEqual({ enabled: false });
  });
  it("đang đọc (Làm mới): mọi nút và ô chọn ngày vô hiệu, nhãn giữ", () => {
    const bar = dayBar({ urlDate: "2026-12-10", known: { date: "2026-12-10", today: TODAY }, reading: true });
    expect(bar).toMatchObject({ label: "Thứ Năm, 10/12/2026", prev: { enabled: false }, next: { enabled: false }, today: { enabled: false } });
    expect(bar.picker.enabled).toBe(false);
  });
});

describe("AC-10 thanh ngày khi chưa biết kết quả (đang đọc, lỗi 422 không có today)", () => {
  it("không có ?date=: nhãn \"Hôm nay\" không dấu, chỉ ô chọn ngày bật, không max", () => {
    expect(dayBar({ urlDate: undefined, known: null, reading: false })).toEqual({
      label: "Hôm nay",
      isToday: false,
      prev: { enabled: false },
      next: { enabled: false },
      today: { enabled: false },
      picker: { enabled: true, value: "" },
    });
  });
  it("?date=2026-12-10: ba nút bật (tính từ URL), ô chọn ngày không có max", () => {
    expect(dayBar({ urlDate: "2026-12-10", known: null, reading: false })).toEqual({
      label: "Thứ Năm, 10/12/2026",
      isToday: false,
      prev: { enabled: true, date: "2026-12-09", ariaLabel: "Ngày trước: Thứ Tư, 09/12/2026" },
      next: { enabled: true, date: "2026-12-11", ariaLabel: "Ngày sau: Thứ Sáu, 11/12/2026" },
      today: { enabled: true },
      picker: { enabled: true, value: "2026-12-10" },
      calendarMonth: "2026-12",
      chatDate: "2026-12-10",
    });
  });
  it("đang đọc lần đầu: mọi điều khiển vô hiệu", () => {
    for (const urlDate of [undefined, "2026-12-10"]) {
      const bar = dayBar({ urlDate, known: null, reading: true });
      expect(bar.prev.enabled || bar.next.enabled || bar.today.enabled || bar.picker.enabled, String(urlDate)).toBe(false);
    }
  });
  it("?date= sai dạng (chỉ khi app lỗi): nhãn Hôm nay, chỉ Hôm nay và ô chọn ngày bật", () => {
    expect(dayBar({ urlDate: "hom-nay", known: null, reading: false })).toEqual({
      label: "Hôm nay",
      isToday: false,
      prev: { enabled: false },
      next: { enabled: false },
      today: { enabled: true },
      picker: { enabled: true, value: "" },
    });
  });
});

describe("091 UI-2 link \"Xem lịch\": tháng của ngày đang xem", () => {
  it("ngày của kết quả thắng ?date=; chỉ có ?date= hợp lệ thì dùng nó; không biết ngày thì vắng", () => {
    expect(dayBar({ urlDate: undefined, known: { date: TODAY, today: TODAY }, reading: true }).calendarMonth).toBe("2026-12");
    expect(dayBar({ urlDate: "2026-11-30", known: { date: "2026-11-30", today: TODAY }, reading: false }).calendarMonth).toBe("2026-11");
    expect(dayBar({ urlDate: "2027-01-04", known: null, reading: true }).calendarMonth).toBe("2027-01");
    expect(dayBar({ urlDate: undefined, known: null, reading: false }).calendarMonth).toBeUndefined();
    expect(dayBar({ urlDate: "2026-02-30", known: null, reading: false }).calendarMonth).toBeUndefined();
  });
});

describe("095 UI-4 link \"Soạn bằng chat\": ngày đang xem", () => {
  it("ngày của kết quả thắng ?date=; chỉ có ?date= hợp lệ thì dùng nó; không biết ngày thì vắng", () => {
    expect(dayBar({ urlDate: undefined, known: { date: TODAY, today: TODAY }, reading: true }).chatDate).toBe(TODAY);
    expect(dayBar({ urlDate: "2027-01-04", known: null, reading: true }).chatDate).toBe("2027-01-04");
    expect(dayBar({ urlDate: undefined, known: null, reading: false }).chatDate).toBeUndefined();
    expect(dayBar({ urlDate: "2026-02-30", known: null, reading: false }).chatDate).toBeUndefined();
  });
});

describe("ô chọn ngày", () => {
  it("chỉ điều hướng khi giá trị đủ YYYY-MM-DD", () => {
    expect(pickedDay("2026-12-01")).toBe("2026-12-01");
    expect(pickedDay("")).toBeNull();
    expect(pickedDay("2026-12")).toBeNull();
  });
});

describe("?date= của URL", () => {
  it("giữ chuỗi; số/boolean do bộ phân tích search đọc ra đổi lại thành chuỗi; vắng giữ vắng", () => {
    expect(dayParamOf("2026-12-10")).toBe("2026-12-10");
    expect(dayParamOf("")).toBe("");
    expect(dayParamOf(20261210)).toBe("20261210");
    expect(dayParamOf(true)).toBe("true");
    expect(dayParamOf(undefined)).toBeUndefined();
  });
});
