import { describe, expect, it } from "vitest";
import {
  allState,
  boardMoveView,
  boardRefusal,
  isRepeatClick,
  latestDay,
  moveTodayOf,
  dayName,
  jiraNoteView,
  joinedView,
  targetSelected,
  moveAsk,
  moveFailureView,
  movedInBoxView,
  pickedDateView,
  recheckDates,
  relativeDayOf,
} from "./move-day-logic.ts";
import { addDays } from "../day/index.ts";

const today = "2026-12-29";

describe("nhãn ngày tương đối theo ngày của server", () => {
  it("hôm nay, hôm qua, còn lại", () => {
    expect(relativeDayOf("2026-12-29", today)).toBe("today");
    expect(relativeDayOf("2026-12-28", today)).toBe("yesterday");
    expect(relativeDayOf("2026-12-27", today)).toBeNull();
    expect(dayName("2026-12-29", today)).toBe("hôm nay, 29/12");
    expect(dayName("2026-12-28", today)).toBe("hôm qua, 28/12");
    expect(dayName("2026-12-24", today)).toBe("Thứ Năm, 24/12/2026");
  });
});

describe("ô chọn ngày", () => {
  const from = today;
  it("trống: gợi ý khoảng", () => {
    expect(pickedDateView("", from, today)).toEqual({ kind: "empty", min: "2026-11-29", text: "Chọn được từ 29/11/2026 tới hôm nay." });
  });
  it("ngoài khoảng và trùng ngày nguồn", () => {
    for (const v of ["2026-12-30", "2026-11-28"]) expect(pickedDateView(v, from, today)).toMatchObject({ kind: "error", text: "Chọn ngày từ 29/11/2026 tới hôm nay, 29/12/2026." });
    expect(pickedDateView(today, from, today)).toMatchObject({ kind: "error", text: "Các dòng đang ở ngày này rồi. Chọn ngày khác." });
  });
  it("hợp lệ, gồm hai đầu khoảng", () => {
    expect(pickedDateView("2026-12-24", from, today)).toMatchObject({ kind: "ok", date: "2026-12-24", text: "Sẽ chuyển sang Thứ Năm, 24/12/2026." });
    expect(pickedDateView("2026-11-29", from, today).kind).toBe("ok");
  });
});

describe("ngày cho lần kiểm sau khi chuyển", () => {
  const month = Array.from({ length: 31 }, (_, i) => addDays(today, i - 30));
  it("ngày đang có cộng ngày đích, không lặp, tăng dần", () => {
    expect(recheckDates([today], "2026-12-28", false, today)).toEqual({ dates: ["2026-12-28", today], outside: false });
    expect(recheckDates(["2026-12-28", today], "2026-12-28", false, today).dates).toEqual(["2026-12-28", today]);
  });
  it("quá 31: bỏ ngày nguồn đã hết dòng; còn dòng thì ngày đích ở ngoài", () => {
    const to = "2026-11-28";
    expect(recheckDates(month, to, true, today)).toEqual({ dates: [to, ...month.slice(0, -1)], outside: false });
    expect(recheckDates(month, to, false, today)).toEqual({ dates: month, outside: true });
  });
});

describe("màn chọn", () => {
  it("câu hỏi và ô Chọn cả ngày", () => {
    expect(moveAsk(3, 3)).toBe("Chuyển cả ngày (3 dòng) sang ngày nào?");
    expect(moveAsk(2, 3)).toBe("Chuyển 2 dòng sang ngày nào?");
    expect(moveAsk(0, 3)).toBe("Chọn ít nhất một dòng để chuyển.");
    expect(moveAsk(0, 0)).toBe("Chọn ít nhất một dòng để chuyển.");
    expect(allState(3, 3)).toEqual({ checked: true, indeterminate: false });
    expect(allState(1, 3)).toEqual({ checked: false, indeterminate: true });
    expect(allState(0, 3)).toEqual({ checked: false, indeterminate: false });
  });
  it("nhắc Jira chỉ cho dòng có thể đã có trên Jira đang được tick, theo ngày của worklog đó", () => {
    const lines = [
      { entryId: 1, ticket: "SM-1", jiraDates: [today] },
      { entryId: 2, ticket: "SM-2", jiraDates: [] },
      { entryId: 3, ticket: "SM-3", jiraDates: ["2026-12-28", today] },
    ];
    expect(jiraNoteView(lines, new Set([2]))).toBeNull();
    expect(jiraNoteView(lines, new Set([1, 2]))).toEqual({
      title: "Worklog ngày 29/12 trên Jira (nếu có) không chuyển theo",
      body: "SM-1 có thể đã log lên Jira ngày 29/12. Mở Jira xem trước: nếu đã có, chuyển rồi log nữa là thành hai worklog.",
    });
    expect(jiraNoteView(lines, new Set([1, 3]))?.title).toBe("Worklog ngày 29/12, 28/12 trên Jira (nếu có) không chuyển theo");
  });
});

describe("sau khi chuyển", () => {
  it("đếm dòng có sẵn ở ngày đích", () => {
    const lines = [
      { entryId: 4, date: "2026-12-28" },
      { entryId: 1, date: "2026-12-28" },
      { entryId: 2, date: today },
    ];
    expect(joinedView(lines, "2026-12-28", [1])).toEqual({ date: "2026-12-28", existing: 1, moved: 1 });
    // Mất trả lời mà thực ra chưa chuyển: không nói gì.
    expect(joinedView(lines, "2026-12-28", [2])).toBeNull();
  });
  it("câu trong hộp, gồm ca ngoài 31 ngày", () => {
    expect(movedInBoxView({ count: 3, to: "2026-12-28", outside: false }, today)).toEqual({
      title: null,
      body: "Đã chuyển 3 dòng sang hôm qua, 28/12. Nháp đã lưu ở ngày mới; chưa ghi gì thêm lên Jira.",
    });
    expect(movedInBoxView({ count: 2, to: today, outside: true }, today)).toEqual({
      title: "Đã chuyển 2 dòng sang hôm nay, 29/12",
      body: "Hộp kiểm tối đa 31 ngày mỗi lần nên ngày đó không có ở đây. Log xong các ngày này rồi mở bảng nháp ngày đó để log.",
    });
  });
  it("câu lỗi theo nơi chuyển", () => {
    const to = "2026-12-28";
    expect(moveFailureView({ error: "draft_changed" }, "box", to, today).title).toBe("Nháp vừa đổi ở nơi khác: kiểm lại");
    expect(moveFailureView({ error: "draft_changed" }, "board", to, today).title).toBe("Chưa dòng nào được chuyển");
    expect(moveFailureView({ error: "too_many_entries", max: 30 }, "board", to, today).body).toBe("Hôm qua, 28/12 sẽ quá 30 dòng nháp. Chọn ít dòng hơn, hoặc chọn ngày khác.");
    expect(moveFailureView({ error: "batch_in_progress" }, "box", to, today).body).toContain("Đợi lô đó xong rồi chuyển lại.");
    expect(moveFailureView({ error: "app_error" }, "box", to, today).title).toBe("Không nhận được trả lời khi chuyển ngày");
    expect(moveFailureView({ error: "app_error" }, "board", to, today).title).toBe("Không nhận được trả lời từ app");
  });
});

describe("nút Chuyển ngày của bảng", () => {
  it("ẩn khi chưa có dòng đã lưu; khoá khi bẩn hay chờ AI", () => {
    expect(boardMoveView({ savedEntries: 0, dirty: false, chatPending: false })).toEqual({ shown: false, hint: null });
    expect(boardMoveView({ savedEntries: 2, dirty: false, chatPending: false })).toEqual({ shown: true, hint: null });
    expect(boardMoveView({ savedEntries: 2, dirty: true, chatPending: true })).toEqual({ shown: true, hint: "draft_dirty" });
    expect(boardMoveView({ savedEntries: 2, dirty: false, chatPending: true })).toEqual({ shown: true, hint: "chat_pending" });
  });
});

describe("hôm nay mới nhất của server", () => {
  it("tab mở qua nửa đêm: lấy ngày muộn nhất server đã trả", () => {
    expect(latestDay("2026-12-29", "2026-12-30", null)).toBe("2026-12-30");
    expect(latestDay(undefined, "2026-12-29")).toBe("2026-12-29");
    expect(latestDay(null, undefined)).toBeNull();
  });
});

describe("bảng bị từ chối", () => {
  it("draft_changed mà đọc lại được thì giữ; đọc lại lỗi thì như mất trả lời", () => {
    expect(boardRefusal({ error: "draft_changed" }, false)).toEqual({ error: "draft_changed" });
    expect(boardRefusal({ error: "draft_changed" }, true)).toEqual({ error: "app_error" });
    expect(boardRefusal({ error: "batch_in_progress" }, true)).toEqual({ error: "batch_in_progress" });
  });
});

describe("bấm đúp", () => {
  it("chỉ lần bấm thứ hai trở đi; bàn phím (detail 0) vẫn chạy", () => {
    expect([0, 1, 2, 3].map(isRepeatClick)).toEqual([false, false, true, true]);
  });
});

describe("hôm nay của màn chuyển", () => {
  it("bản đọc nháp đang ổn thì bỏ today của form gốc (đồng hồ server lùi)", () => {
    expect(moveTodayOf({ read: "2026-12-29", reminder: null, base: "2026-12-30" })).toBe("2026-12-29");
    expect(moveTodayOf({ read: "2026-12-29", reminder: "2026-12-30", base: null })).toBe("2026-12-30");
  });
  it("chưa đọc được nháp thì còn today của form gốc", () => {
    expect(moveTodayOf({ read: null, reminder: undefined, base: "2026-12-29" })).toBe("2026-12-29");
  });
});

describe("targetSelected", () => {
  it("cả ngày thì chọn ngày đích, kể cả khi đang bỏ chọn", () => {
    expect(targetSelected(true, true, false)).toBe(true);
    expect(targetSelected(true, false, false)).toBe(true);
  });
  it("vài dòng: ngày mới vào hộp thì không chọn, ngày đã có giữ nguyên lựa chọn", () => {
    expect(targetSelected(false, false, false)).toBe(false);
    expect(targetSelected(false, true, true)).toBe(true);
    expect(targetSelected(false, true, false)).toBe(false);
  });
});
