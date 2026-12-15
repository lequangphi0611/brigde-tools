import { describe, expect, it } from "vitest";
import type { ShortDays, WorklogReminder } from "./api.ts";
import {
  bannerViewOf,
  canAddTime,
  ddmmyyyy,
  notificationOf,
  notifyPermissionOf,
  reminderKeyOf,
  saveErrorText,
  settingsStateOf,
  shortDayCountOf,
  shortDaysBadge,
  tabTitleOf,
  timesWith,
  timesWithout,
} from "./reminder-logic.ts";
import { loadDismissed, loadNotified, saveDismissed, saveNotified, type StorageLike } from "./reminder-storage.ts";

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

const due17 = (now: string, shortDays: ShortDays = ok(25)): WorklogReminder => ({
  today: "2026-12-11",
  now,
  times: ["09:00", "17:30"],
  due: { time: "17:30", at: "2026-12-11T10:30:00.000Z" },
  shortDays,
});

describe("092 AC-9/AC-10 bannerViewOf", () => {
  it("không có mốc đã tới → không banner", () => {
    expect(bannerViewOf(reminder(ok(25)), null)).toBeNull();
    expect(bannerViewOf(undefined, null)).toBeNull();
  });
  it("mốc đã tới: giờ + câu số ngày khi ok ≥ 1", () => {
    expect(bannerViewOf(due17("2026-12-11T10:31:00Z"), null)).toEqual({ time: "17:30", key: "2026-12-11 17:30", shortDays: 25 });
  });
  it("chưa kết nối, đang đếm, lỗi, 0 ngày → banner không có câu số ngày", () => {
    for (const s of [{ state: "not_connected" }, { state: "counting" }, { state: "error", kind: "http", refreshing: false }, ok(0)] as ShortDays[]) {
      expect(bannerViewOf(due17("2026-12-11T10:31:00Z", s), null)?.shortDays).toBeNull();
    }
  });
  it("đã đóng đúng mốc → ẩn; mốc khác (giờ khác, ngày khác) → hiện lại", () => {
    expect(bannerViewOf(due17("2026-12-11T10:31:00Z"), "2026-12-11 17:30")).toBeNull();
    expect(bannerViewOf(due17("2026-12-11T10:31:00Z"), "2026-12-11 09:00")).not.toBeNull();
    expect(bannerViewOf(due17("2026-12-11T10:31:00Z"), "2026-12-10 17:30")).not.toBeNull();
  });
  it("khoá mốc", () => {
    expect(reminderKeyOf("2026-12-12", "09:00")).toBe("2026-12-12 09:00");
  });
});

describe("092 AC-11 notificationOf", () => {
  it("trong 5 phút sau mốc theo đồng hồ server: tiêu đề, thân như banner (không link), tag theo ngày + giờ", () => {
    expect(notificationOf(due17("2026-12-11T10:30:20Z"), null)).toEqual({
      key: "2026-12-11 17:30",
      title: "Worklog Assistant",
      body: "Đến giờ log work (17:30). Bạn còn 25 ngày thiếu giờ.",
      tag: "worklog-reminder-2026-12-11-17:30",
    });
    expect(notificationOf(due17("2026-12-11T10:35:00Z"), null)).not.toBeNull();
    expect(notificationOf(due17("2026-12-11T10:30:20Z", { state: "counting" }), null)?.body).toBe("Đến giờ log work (17:30).");
  });
  it("mở app muộn (> 5 phút), đã thông báo mốc này, không có mốc → không", () => {
    expect(notificationOf(due17("2026-12-11T10:35:01Z"), null)).toBeNull();
    expect(notificationOf(due17("2026-12-11T10:40:00Z"), null)).toBeNull();
    expect(notificationOf(due17("2026-12-11T10:30:20Z"), "2026-12-11 17:30")).toBeNull();
    expect(notificationOf(reminder(ok(25)), null)).toBeNull();
  });
});

describe("092 AC-11 notifyPermissionOf", () => {
  it("origin không an toàn thắng mọi thứ, rồi không hỗ trợ, rồi quyền", () => {
    expect(notifyPermissionOf({ secure: false, supported: true, permission: "granted" })).toBe("insecure");
    expect(notifyPermissionOf({ secure: true, supported: false })).toBe("unsupported");
    expect(notifyPermissionOf({ secure: true, supported: true, permission: "granted" })).toBe("granted");
    expect(notifyPermissionOf({ secure: true, supported: true, permission: "denied" })).toBe("denied");
    expect(notifyPermissionOf({ secure: true, supported: true, permission: "default" })).toBe("default");
    expect(notifyPermissionOf({ secure: true, supported: true })).toBe("default");
  });
});

describe("092 AC-8 khối giờ nhắc", () => {
  it("câu lỗi theo mã; trùng giờ chèn giờ vừa thêm", () => {
    expect(saveErrorText("duplicate_time", "09:00")).toBe("Giờ 09:00 đã có trong danh sách.");
    expect(saveErrorText("too_many_times", "06:00")).toBe("Tối đa 5 giờ nhắc. Xoá một giờ để thêm giờ khác.");
    expect(saveErrorText("invalid_time", "x")).toBe("Giờ không hợp lệ: nhập giờ và phút từ 00:00 đến 23:59.");
    expect(saveErrorText("app_error", null)).toBe("Không lưu được giờ nhắc. App không phản hồi: kiểm tra app còn chạy rồi thử lại.");
  });
  it("data-state", () => {
    expect(settingsStateOf({ hasData: false, loadFailed: false, saving: false, error: false })).toBe("loading");
    expect(settingsStateOf({ hasData: false, loadFailed: true, saving: false, error: false })).toBe("load_error");
    expect(settingsStateOf({ hasData: true, loadFailed: true, saving: false, error: false })).toBe("ready");
    expect(settingsStateOf({ hasData: true, loadFailed: false, saving: true, error: true })).toBe("saving");
    expect(settingsStateOf({ hasData: true, loadFailed: false, saving: false, error: true })).toBe("error");
  });
  it("nút Thêm giờ: ô có giá trị, không đang lưu, dưới 5 giờ", () => {
    expect(canAddTime("17:30", 0, false)).toBe(true);
    expect(canAddTime("", 0, false)).toBe(false);
    expect(canAddTime("17:30", 0, true)).toBe(false);
    expect(canAddTime("17:30", 4, false)).toBe(true);
    expect(canAddTime("17:30", 5, false)).toBe(false);
  });
  it("danh sách gửi: thêm nối cuối (server sắp xếp, báo trùng), xoá bỏ đúng giờ", () => {
    expect(timesWith(["09:00", "17:30"], "09:00")).toEqual(["09:00", "17:30", "09:00"]);
    expect(timesWithout(["09:00", "17:30"], "09:00")).toEqual(["17:30"]);
  });
});

describe("092 D-8 khoá localStorage", () => {
  const memory = (): StorageLike & { data: Map<string, string> } => {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  };
  it("đúng tên khoá, giá trị \"<today> <time>\"", () => {
    const m = memory();
    saveDismissed("2026-12-11 17:30", () => m);
    saveNotified("2026-12-11 09:00", () => m);
    expect(m.data.get("worklog-reminder-dismissed")).toBe("2026-12-11 17:30");
    expect(m.data.get("worklog-reminder-notified")).toBe("2026-12-11 09:00");
    expect(loadDismissed(() => m)).toBe("2026-12-11 17:30");
    expect(loadNotified(() => m)).toBe("2026-12-11 09:00");
  });
  it("storage bị chặn: đọc null, ghi bỏ qua", () => {
    const broken = (): StorageLike => {
      throw new Error("blocked");
    };
    expect(loadDismissed(broken)).toBeNull();
    expect(() => saveNotified("x", broken)).not.toThrow();
  });
});
