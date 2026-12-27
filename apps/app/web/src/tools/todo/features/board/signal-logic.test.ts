import { describe, expect, it } from "vitest";
import type { BoardDto } from "./api.ts";
import { checkDue, dueEcho, dueView, fullDay, hasSignal, isDoingSet, isImportantSet, quickDues, signalMap, withDoing, withoutDoing, withDue, withImportant } from "./signal-logic.ts";

const TODAY = "2026-12-01";

describe("150a AC-3 chữ của hạn theo ngày của server", () => {
  it.each([
    ["2026-11-28", "Quá hạn 3 ngày"],
    ["2026-11-30", "Quá hạn 1 ngày"],
    ["2026-12-01", "Hạn hôm nay"],
    ["2026-12-02", "Hạn ngày mai"],
    ["2026-12-04", "Hạn Thứ Sáu 04/12"],
    ["2027-01-05", "Hạn Thứ Ba 05/01/2027"],
  ])("%s → %s", (due, text) => expect(dueView(TODAY, due).text).toBe(text));

  it("quá hạn mang ngày đầy đủ ở title, hôm nay được đánh dấu", () => {
    expect(dueView(TODAY, "2026-11-28")).toMatchObject({ overdue: true, today: false, title: "Thứ Bảy 28/11/2026" });
    expect(dueView(TODAY, TODAY)).toMatchObject({ overdue: false, today: true, title: null });
  });
});

describe("150a AC-4 kiểm ngày lúc Lưu", () => {
  it("trống hoặc mới nhập một phần", () => {
    expect(checkDue("", false)).toEqual({ kind: "incomplete" });
    expect(checkDue("", true)).toEqual({ kind: "incomplete" });
  });
  it("ngoài 2000 tới 2099", () => {
    for (const value of ["0026-12-03", "1999-12-31", "2100-01-01", "20260-01-01"]) expect(checkDue(value, false)).toEqual({ kind: "year" });
    for (const value of ["2000-01-01", "2099-12-31"]) expect(checkDue(value, false)).toEqual({ kind: "ok", due: value });
  });
  it("đọc lại thứ và ngày, ngày đã qua thì kèm số ngày", () => {
    expect(fullDay("2026-12-04")).toBe("Thứ Sáu 04/12/2026");
    expect(dueEcho(TODAY, "2026-12-04")).toBe("Thứ Sáu 04/12/2026");
    expect(dueEcho(TODAY, "2026-11-28")).toBe("Thứ Bảy 28/11/2026, đã qua 3 ngày");
    expect(dueEcho(TODAY, "0026-12-03")).toBeNull();
    expect(dueEcho(TODAY, "")).toBeNull();
  });
});

describe("150a vá tín hiệu trong bảng", () => {
  const board: BoardDto = { layout: "grid", stickies: [], today: { day: TODAY, items: [], previous: null }, plan: { day: "2099-01-01", items: [] }, signals: [] };

  it("AC-12: vá một giá trị không đụng giá trị kia", () => {
    const marked = withImportant(board, 1, true);
    const both = withDue(marked, 1, "2026-12-04");
    expect(signalMap(both).get(1)).toEqual({ important: true, due: "2026-12-04", doing: false });
    expect(signalMap(withImportant(both, 1, false)).get(1)).toEqual({ important: false, due: "2026-12-04", doing: false });
    expect(signalMap(withDue(both, 1, null)).get(1)).toEqual({ important: true, due: null, doing: false });
  });

  it("hết cả hai thì không còn phần tử; phần khác của bảng giữ nguyên", () => {
    const cleared = withImportant(withImportant(board, 1, true), 1, false);
    expect(cleared.signals).toEqual([]);
    expect(cleared.today).toBe(board.today);
  });

  it("151a: đang có cờ thì giữ mốc đánh dấu, vừa đặt thì chưa biết mốc, bỏ cờ thì mất mốc", () => {
    const at = "2026-11-20T00:00:00.000Z";
    const had: BoardDto = { ...board, signals: [{ item: { kind: "task", id: 1 }, important: true, importantAt: at, due: "2026-12-04", doing: false }] };
    expect(withImportant(had, 1, true).signals[0]!.importantAt).toBe(at);
    expect(withDue(had, 1, null).signals[0]!.importantAt).toBe(at);
    expect(withImportant(had, 1, false).signals[0]!.importantAt).toBeNull();
    expect(withImportant(board, 1, true).signals[0]!.importantAt).toBeNull();
  });

  it("AC-11: đọc lại để biết server đã ghi cờ chưa", () => {
    expect(isImportantSet(withImportant(board, 1, true), { taskId: 1, important: true })).toBe(true);
    expect(isImportantSet(board, { taskId: 1, important: true })).toBe(false);
    expect(isImportantSet(board, { taskId: 1, important: false })).toBe(true);
  });
});

describe("192 AC-15 hạn nhanh theo ngày của server", () => {
  it("có Hôm nay và Ngày mai, qua tháng và qua năm", () => {
    expect(quickDues("2027-06-30", null)).toEqual([{ when: "today", due: "2027-06-30" }, { when: "tomorrow", due: "2027-07-01" }]);
    expect(quickDues("2026-12-31", null)[1]).toEqual({ when: "tomorrow", due: "2027-01-01" });
  });

  it("đang có đúng hạn đó thì bỏ nút trùng", () => {
    expect(quickDues("2027-06-30", "2027-06-30").map((d) => d.when)).toEqual(["tomorrow"]);
    expect(quickDues("2027-06-30", "2027-07-01").map((d) => d.when)).toEqual(["today"]);
  });
});

describe("195 vá nhãn Đang làm trong bảng", () => {
  const board: BoardDto = { layout: "grid", stickies: [], today: { day: TODAY, items: [], previous: null }, plan: { day: "2099-01-01", items: [] }, signals: [] };

  it("AC-6: nhãn đứng một mình vẫn còn phần tử; hết cả ba mới gỡ", () => {
    const marked = withDoing(board, 1, true);
    expect(signalMap(marked).get(1)).toEqual({ important: false, due: null, doing: true });
    expect(withDoing(marked, 1, false).signals).toEqual([]);
  });

  it("AC-6: bỏ cờ hay hạn không mất nhãn, bỏ nhãn không mất cờ và hạn", () => {
    const all = withDoing(withDue(withImportant(board, 1, true), 1, "2026-12-04"), 1, true);
    expect(signalMap(withDue(withImportant(all, 1, false), 1, null)).get(1)).toEqual({ important: false, due: null, doing: true });
    expect(signalMap(withDoing(all, 1, false)).get(1)).toEqual({ important: true, due: "2026-12-04", doing: false });
  });

  it("AC-6: khu Ngày mai bỏ nhãn; chỉ có nhãn thì không còn gì để hiện", () => {
    expect(withoutDoing({ important: false, due: null, doing: true })).toBeNull();
    expect(withoutDoing({ important: true, due: null, doing: true })).toEqual({ important: true, due: null, doing: false });
    expect(withoutDoing(null)).toBeNull();
    expect(hasSignal({ important: false, due: null, doing: true })).toBe(true);
    expect(hasSignal({ important: false, due: null, doing: false })).toBe(false);
  });

  it("AC-7: đọc lại để biết server đã ghi nhãn chưa", () => {
    expect(isDoingSet(withDoing(board, 1, true), { taskId: 1, doing: true })).toBe(true);
    expect(isDoingSet(board, { taskId: 1, doing: true })).toBe(false);
    expect(isDoingSet(board, { taskId: 1, doing: false })).toBe(true);
  });
});
