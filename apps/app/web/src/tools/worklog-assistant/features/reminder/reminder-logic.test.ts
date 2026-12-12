import { describe, expect, it } from "vitest";
import type { ShortDays, WorklogReminder } from "./api.ts";
import { ddmmyyyy, shortDayCountOf, shortDaysBadge, tabTitleOf } from "./reminder-logic.ts";

const ok = (count: number, from: string | null = "2026-11-01"): ShortDays => ({ state: "ok", count, from, to: from === null ? null : "2026-12-10", readAt: from === null ? null : "2026-12-11T03:00:00.000Z", refreshing: false });
const reminder = (shortDays: ShortDays): WorklogReminder => ({ today: "2026-12-11", now: "2026-12-11T03:00:00.000Z", times: [], due: null, shortDays });

describe("092 ddmmyyyy", () => {
  it("đổi chuỗi YYYY-MM-DD, không dùng múi giờ", () => {
    expect(ddmmyyyy("2026-11-01")).toBe("01/11/2026");
    expect(ddmmyyyy("2027-12-31")).toBe("31/12/2027");
  });
});

describe("092 D-8 shortDayCountOf", () => {
  it("chỉ ok mới có số; trạng thái khác là 0", () => {
    expect(shortDayCountOf(ok(25))).toBe(25);
    expect(shortDayCountOf(ok(0, null))).toBe(0);
    expect(shortDayCountOf({ state: "counting" })).toBe(0);
    expect(shortDayCountOf({ state: "error", kind: "too_many_issues", refreshing: false })).toBe(0);
    expect(shortDayCountOf({ state: "needs_reentry" })).toBe(0);
    expect(shortDayCountOf(undefined)).toBe(0);
  });
  it("đang làm mới vẫn giữ số cũ", () => {
    expect(shortDayCountOf({ ...ok(25), refreshing: true } as ShortDays)).toBe(25);
  });
});

describe("092 AC-1 shortDaysBadge", () => {
  it("ok ≥ 1: số + câu mô tả ngày DD/MM/YYYY + testid ngoài tiền tố nav-worklog-", () => {
    const badge = shortDaysBadge(reminder(ok(25)));
    expect(badge).toEqual({ count: 25, description: "25 ngày thiếu giờ, tính từ 01/11/2026", testId: "worklog-short-days-badge" });
    expect(badge?.testId?.startsWith("nav-worklog-")).toBe(false);
    expect(badge).not.toHaveProperty("tone");
    expect(shortDaysBadge(reminder(ok(1, "2026-12-08")))?.description).toBe("1 ngày thiếu giờ, tính từ 08/12/2026");
  });
  it("0, đang đếm, lỗi, chưa đặt, chưa kết nối, cần nhập lại, chưa có dữ liệu → không badge", () => {
    expect(shortDaysBadge(reminder(ok(0, null)))).toBeNull();
    expect(shortDaysBadge(reminder(ok(0)))).toBeNull();
    for (const s of [{ state: "counting" }, { state: "error", kind: "http", refreshing: true }, { state: "unset" }, { state: "not_connected" }, { state: "needs_reentry" }] as ShortDays[]) {
      expect(shortDaysBadge(reminder(s))).toBeNull();
    }
    expect(shortDaysBadge(undefined)).toBeNull();
  });
});

describe("092 AC-7 tabTitleOf", () => {
  const T0 = "GH Issue Translator";
  it("không có ngày thiếu: tiêu đề gốc (kể cả nửa nhịp luân phiên)", () => {
    expect(tabTitleOf(T0, 0, false)).toBe(T0);
    expect(tabTitleOf(T0, 0, true)).toBe(T0);
  });
  it("có ngày thiếu: (N) gốc; nửa nhịp: (N) Thiếu log", () => {
    expect(tabTitleOf(T0, 25, false)).toBe("(25) GH Issue Translator");
    expect(tabTitleOf(T0, 25, true)).toBe("(25) Thiếu log");
    expect(tabTitleOf(T0, 1, false)).toBe("(1) GH Issue Translator");
  });
});
