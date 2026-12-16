import { afterEach, describe, expect, it } from "vitest";
import { dayReadOf, parseWorklogDay, worklogDayQueryKey, worklogDayUrl, type DayRead, type DayReadFailure, type MyWorklogDayDto } from "./api.ts";
import { addDays, dayLabel, dayPageDate, dayView, errorCopyOf, errorDataOf, formatWorklogDuration, isCalendarDay } from "./day-logic.ts";

const ORIGINAL_TZ = process.env.TZ;
afterEach(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

const worklog = {
  id: "10001",
  issueKey: "ABC-1",
  issueSummary: "Sửa lỗi đăng nhập",
  startedAt: "2026-12-11T09:00:00.000+0700",
  startTime: "09:00",
  timeSpentSeconds: 7200,
  issueUrl: "https://jira.e2e.test/browse/ABC-1",
};
const dayJson = { date: "2026-12-11", today: "2026-12-11", readAt: "2026-12-11T03:00:00.000Z", readTime: "10:00", totalSeconds: 7200, worklogs: [worklog] };
const day = parseWorklogDay(dayJson)!;
const ok = (d: MyWorklogDayDto = day): DayRead => ({ kind: "ok", day: d });

describe("AC-15 formatWorklogDuration (D-7, Câu hỏi 14)", () => {
  it("<h>h <m>m, bỏ phần 0 trừ khi cả hai bằng 0, bỏ giây lẻ, không quy đổi sang ngày", () => {
    const cases: Array<[number, string]> = [
      [0, "0h"],
      [59, "0h"],
      [1800, "30m"],
      [2700, "45m"],
      [3600, "1h"],
      [7200, "2h"],
      [5400, "1h 30m"],
      [8100, "2h 15m"],
      [10800, "3h"],
      [23400, "6h 30m"],
      [23459, "6h 30m"],
      [25200, "7h"],
      [28800, "8h"],
      [90000, "25h"],
      [604800, "168h"],
    ];
    for (const [s, want] of cases) expect(formatWorklogDuration(s), String(s)).toBe(want);
  });
  it("giá trị không hợp lệ → 0h", () => {
    expect(formatWorklogDuration(-60)).toBe("0h");
    expect(formatWorklogDuration(Number.NaN)).toBe("0h");
    expect(formatWorklogDuration(Number.POSITIVE_INFINITY)).toBe("0h");
  });
});

describe("AC-1, AC-4 nhãn ngày và ngày trước/sau (số học UTC trên chuỗi)", () => {
  it("nhãn \"<Thứ>, DD/MM/YYYY\" đủ bảy thứ", () => {
    expect(dayLabel("2026-12-11")).toBe("Thứ Sáu, 11/12/2026");
    expect(dayLabel("2026-12-12")).toBe("Thứ Bảy, 12/12/2026");
    expect(dayLabel("2026-12-13")).toBe("Chủ Nhật, 13/12/2026");
    expect(dayLabel("2026-12-14")).toBe("Thứ Hai, 14/12/2026");
    expect(dayLabel("2026-12-01")).toBe("Thứ Ba, 01/12/2026");
    expect(dayLabel("2026-12-02")).toBe("Thứ Tư, 02/12/2026");
    expect(dayLabel("2026-12-10")).toBe("Thứ Năm, 10/12/2026");
    expect(dayLabel("2000-01-01")).toBe("Thứ Bảy, 01/01/2000");
  });
  it("không phụ thuộc múi giờ của tiến trình (trình duyệt)", () => {
    for (const tz of ["America/Los_Angeles", "Pacific/Kiritimati", "Pacific/Pago_Pago", "Asia/Ho_Chi_Minh", "UTC"]) {
      process.env.TZ = tz;
      expect(dayLabel("2026-12-11"), tz).toBe("Thứ Sáu, 11/12/2026");
      expect(addDays("2026-12-11", -1), tz).toBe("2026-12-10");
      expect(addDays("2026-03-08", 1), tz).toBe("2026-03-09");
      expect(addDays("2026-11-01", -1), tz).toBe("2026-10-31");
    }
  });
  it("addDays qua cuối tháng, cuối năm, 29/02", () => {
    expect(addDays("2026-12-01", -1)).toBe("2026-11-30");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2028-02-29", 1)).toBe("2028-03-01");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(addDays("2000-01-01", -1)).toBe("1999-12-31");
  });
  it("isCalendarDay chỉ nhận ngày có thật dạng YYYY-MM-DD; dayLabel/addDays ném với chuỗi khác", () => {
    for (const good of ["2026-12-11", "2028-02-29", "1999-12-31", "0099-01-01"]) expect(isCalendarDay(good), good).toBe(true);
    for (const bad of ["2026-02-30", "2027-02-29", "2026-13-01", "2026-1-5", "", " 2026-12-11", "hom-nay", "20261211"]) expect(isCalendarDay(bad), bad).toBe(false);
    expect(() => dayLabel("2026-02-30")).toThrow(TypeError);
    expect(() => addDays("hom-nay", 1)).toThrow(TypeError);
  });
});

describe("D-6 ánh xạ phản hồi → DayRead", () => {
  it("200 đúng dạng → ok, chỉ giữ trường đã biết; summary null giữ null", () => {
    const r = dayReadOf({ status: 200, json: { ...dayJson, extra: 1, worklogs: [{ ...worklog, author: "x", issueSummary: null }] } });
    expect(r.kind).toBe("ok");
    const d = (r as { day: MyWorklogDayDto }).day;
    expect(Object.keys(d).sort()).toEqual(["date", "readAt", "readTime", "today", "totalSeconds", "worklogs"]);
    expect(Object.keys(d.worklogs[0]!).sort()).toEqual(["id", "issueKey", "issueSummary", "issueUrl", "startTime", "startedAt", "timeSpentSeconds"]);
    expect(d.worklogs[0]!.issueSummary).toBeNull();
  });
  it("113 D-5: description là khoá tuỳ chọn (chuỗi, giữ xuống dòng); vắng thì không có khoá", () => {
    const r = dayReadOf({ status: 200, json: { ...dayJson, worklogs: [{ ...worklog, description: "Review PR\nvà họp" }, { ...worklog, id: "10002" }] } });
    const d = (r as { day: MyWorklogDayDto }).day;
    expect(d.worklogs[0]!.description).toBe("Review PR\nvà họp");
    expect(Object.keys(d.worklogs[1]!)).not.toContain("description");
  });
  it("200 sai dạng → app_error (ngày không có thật, giờ sai, link không phải http(s), giây âm)", () => {
    const bads: unknown[] = [
      null,
      { ...dayJson, date: "2026-02-30" },
      { ...dayJson, today: 20261211 },
      { ...dayJson, readTime: "10h" },
      { ...dayJson, totalSeconds: -1 },
      { ...dayJson, worklogs: {} },
      { ...dayJson, worklogs: [{ ...worklog, issueUrl: "javascript:alert(1)" }] },
      { ...dayJson, worklogs: [{ ...worklog, startTime: "9:00" }] },
      { ...dayJson, worklogs: [{ ...worklog, timeSpentSeconds: 1.5 }] },
      { ...dayJson, worklogs: [{ ...worklog, issueSummary: 3 }] },
      { ...dayJson, worklogs: [{ ...worklog, description: null }] },
      { ...dayJson, worklogs: [{ ...worklog, description: 42 }] },
    ];
    for (const json of bads) expect(dayReadOf({ status: 200, json }), JSON.stringify(json)).toEqual({ kind: "failed", failure: { kind: "app_error" } });
  });
  it("400 invalid_date; 409 ba trạng thái kết nối; 422 unauthorized → cần nhập lại", () => {
    expect(dayReadOf({ status: 400, json: { error: "invalid_date", today: "2026-12-11" } })).toEqual({ kind: "invalid_date" });
    expect(dayReadOf({ status: 409, json: { error: "jira_url_not_set" } })).toEqual({ kind: "connection", reason: "unset" });
    expect(dayReadOf({ status: 409, json: { error: "not_connected" } })).toEqual({ kind: "connection", reason: "not_connected" });
    expect(dayReadOf({ status: 409, json: { error: "needs_reentry" } })).toEqual({ kind: "connection", reason: "needs_reentry" });
    expect(dayReadOf({ status: 422, json: { error: "jira_read_failed", read: { kind: "unauthorized" } } })).toEqual({ kind: "connection", reason: "needs_reentry" });
  });
  it("422 các kind khác → failed, giữ status (http) và reason (unreachable)", () => {
    const kinds = ["forbidden", "redirect", "not_jira", "too_large", "too_many_issues", "too_many_worklogs", "incomplete"] as const;
    for (const kind of kinds) expect(dayReadOf({ status: 422, json: { error: "jira_read_failed", read: { kind } } })).toEqual({ kind: "failed", failure: { kind } });
    expect(dayReadOf({ status: 422, json: { error: "jira_read_failed", read: { kind: "http", status: 503 } } })).toEqual({ kind: "failed", failure: { kind: "http", status: 503 } });
    expect(dayReadOf({ status: 422, json: { error: "jira_read_failed", read: { kind: "unreachable", reason: "timeout" } } })).toEqual({
      kind: "failed",
      failure: { kind: "unreachable", reason: "timeout" },
    });
  });
  it("lỗi mạng, mã lạ, thân hỏng → app_error", () => {
    const appError = { kind: "failed", failure: { kind: "app_error" } };
    expect(dayReadOf(null)).toEqual(appError);
    expect(dayReadOf({ status: 500, json: null })).toEqual(appError);
    expect(dayReadOf({ status: 403, json: { error: "forbidden" } })).toEqual(appError);
    expect(dayReadOf({ status: 400, json: { error: "invalid_input" } })).toEqual(appError);
    expect(dayReadOf({ status: 409, json: { error: "other" } })).toEqual(appError);
    expect(dayReadOf({ status: 422, json: { error: "jira_read_failed", read: { kind: "http" } } })).toEqual(appError);
    expect(dayReadOf({ status: 422, json: { error: "jira_read_failed", read: { kind: "unreachable", reason: "moon" } } })).toEqual(appError);
    expect(dayReadOf({ status: 422, json: { error: "jira_read_failed", read: { kind: "weird" } } })).toEqual(appError);
  });
  it("URL và query key: `date` gửi nguyên văn (đã mã hoá), vắng thì không có query", () => {
    expect(worklogDayUrl(undefined)).toBe("/api/worklog-assistant/worklogs");
    expect(worklogDayUrl("2026-12-10")).toBe("/api/worklog-assistant/worklogs?date=2026-12-10");
    expect(worklogDayUrl("")).toBe("/api/worklog-assistant/worklogs?date=");
    expect(worklogDayUrl("a&userId=8")).toBe("/api/worklog-assistant/worklogs?date=a%26userId%3D8");
    expect(worklogDayQueryKey(undefined)).toEqual(["worklog-assistant", "worklogs", "today"]);
    expect(worklogDayQueryKey("2026-12-10")).toEqual(["worklog-assistant", "worklogs", "2026-12-10"]);
  });
});

describe("AC-1, AC-5, AC-7, AC-8, AC-10 trạng thái trang", () => {
  it("chưa có kết quả → loading; có worklog → ready; không có → empty", () => {
    expect(dayView(undefined, false).state).toBe("loading");
    expect(dayView(undefined, true).state).toBe("loading");
    expect(dayView(ok(), false)).toEqual({ state: "ready", day, refreshing: false, failure: null });
    expect(dayView(ok({ ...day, totalSeconds: 0, worklogs: [] }), false).state).toBe("empty");
  });
  it("Làm mới giữ kết quả cũ (refreshing); Thử lại sau lỗi → loading", () => {
    expect(dayView(ok(), true)).toEqual({ state: "ready", day, refreshing: true, failure: null });
    const failed: DayRead = { kind: "failed", failure: { kind: "http", status: 429 } };
    expect(dayView(failed, false)).toEqual({ state: "error", day: null, refreshing: false, failure: { kind: "http", status: 429 } });
    expect(dayView(failed, true).state).toBe("loading");
  });
  it("invalid_date và ba trạng thái kết nối", () => {
    expect(dayView({ kind: "invalid_date" }, false).state).toBe("invalid_date");
    for (const reason of ["unset", "not_connected", "needs_reentry"] as const) expect(dayView({ kind: "connection", reason }, false).state).toBe(reason);
  });
  it("data-date: ngày của kết quả, không có thì ?date= của URL, không có thì vắng", () => {
    expect(dayPageDate(dayView(ok(), false), undefined)).toBe("2026-12-11");
    expect(dayPageDate(dayView(ok({ ...day, date: "2026-12-12", today: "2026-12-12" }), false), undefined)).toBe("2026-12-12");
    expect(dayPageDate(dayView({ kind: "failed", failure: { kind: "app_error" } }, false), "2026-12-10")).toBe("2026-12-10");
    expect(dayPageDate(dayView(undefined, true), undefined)).toBeUndefined();
  });
});

describe("AC-10 câu lỗi theo kind (mục UI)", () => {
  const ADMIN_ASK = "Địa chỉ Jira của app có thể chưa đúng. Báo admin kiểm tra ở Cài đặt Jira.";
  const cases: Array<[DayReadFailure, string, string]> = [
    [{ kind: "forbidden" }, "Jira từ chối quyền truy cập (403)", "Token có thể vẫn đúng. Đăng nhập Jira trên trình duyệt để xem tài khoản có bị khoá hoặc đang yêu cầu CAPTCHA không; nếu vẫn lỗi, báo admin."],
    [{ kind: "redirect" }, "Jira chuyển hướng sang trang khác", ADMIN_ASK],
    [{ kind: "http", status: 404 }, "Không tìm thấy API của Jira (404)", ADMIN_ASK],
    [{ kind: "http", status: 400 }, "Jira không chạy được truy vấn worklog (400)", "Jira này có thể không nhận cách app tìm worklog. Báo admin."],
    [{ kind: "http", status: 429 }, "Jira đang giới hạn số yêu cầu (429)", "Đợi ít phút rồi thử lại."],
    [{ kind: "http", status: 503 }, "Jira trả lỗi (HTTP 503)", "Thử lại sau; nếu vẫn lỗi, báo admin."],
    [{ kind: "not_jira" }, "Phản hồi không phải của Jira", "Có phản hồi nhưng không đúng dạng của Jira, có thể là proxy hoặc một trang khác. Báo admin kiểm tra địa chỉ Jira."],
    [{ kind: "too_large" }, "Dữ liệu worklog quá lớn để đọc", "Một ticket có quá nhiều worklog (thường là ticket log work chung của cả team), vượt giới hạn app đọc một lần. Báo admin."],
    [{ kind: "too_many_worklogs" }, "Một ticket có quá nhiều worklog", "Một ticket có hơn 5000 worklog, vượt giới hạn app đọc một lần. Báo admin."],
    [{ kind: "too_many_issues" }, "Quá nhiều ticket để đọc", "Bạn có worklog trên hơn 50 ticket trong 3 ngày quanh ngày này, vượt giới hạn app đọc một lần. Báo admin."],
    [{ kind: "incomplete" }, "Jira trả thiếu dữ liệu", "Jira không trả đủ worklog theo từng trang như app cần. Thử lại; nếu vẫn lỗi, báo admin."],
    [{ kind: "unreachable", reason: "timeout" }, "Không kết nối được tới Jira", "Jira phản hồi quá chậm, chưa đọc xong worklog trong 30 giây. Thử lại sau; nếu vẫn lỗi, báo admin."],
    [{ kind: "unreachable", reason: "dns" }, "Không kết nối được tới Jira", "Máy chạy app không tìm thấy tên máy của Jira. Báo admin."],
    [{ kind: "unreachable", reason: "refused" }, "Không kết nối được tới Jira", "Máy chủ Jira từ chối kết nối. Báo admin."],
    [{ kind: "unreachable", reason: "tls" }, "Không kết nối được tới Jira", "Chứng chỉ TLS của Jira không được tin cậy hoặc không khớp tên máy. Báo admin."],
    [{ kind: "unreachable", reason: "network" }, "Không kết nối được tới Jira", "Lỗi mạng không rõ loại. Thử lại sau; nếu vẫn lỗi, báo admin."],
    [{ kind: "app_error" }, "App không phản hồi", "Kiểm tra app còn chạy rồi thử lại."],
  ];
  it("tiêu đề + thân đúng nguyên văn cho cả 17 trường hợp", () => {
    for (const [failure, title, body] of cases) expect(errorCopyOf(failure), JSON.stringify(failure)).toEqual({ title, body });
  });
  it("data-status chỉ cho http, data-reason chỉ cho unreachable", () => {
    expect(errorDataOf({ kind: "http", status: 429 })).toEqual({ "data-kind": "http", "data-status": "429" });
    expect(errorDataOf({ kind: "unreachable", reason: "dns" })).toEqual({ "data-kind": "unreachable", "data-reason": "dns" });
    expect(errorDataOf({ kind: "forbidden" })).toEqual({ "data-kind": "forbidden" });
    expect(errorDataOf({ kind: "app_error" })).toEqual({ "data-kind": "app_error" });
  });
});

describe("102 AC-13 Notice kết nối trang ngày theo Loại Jira", () => {
  it("not_connected: Cloud nói email và API token; loại chưa có → câu Server; lý do khác giữ nguyên", async () => {
    const { connectionNoticeOf } = await import("./day-logic.ts");
    const { copy } = await import("./day-copy.ts");
    expect(connectionNoticeOf("not_connected", "cloud")).toEqual({
      title: copy.connection.not_connected.title,
      body: "Kết nối Jira bằng email và API token Atlassian của chính bạn để xem worklog theo ngày.",
    });
    expect(connectionNoticeOf("not_connected", undefined)).toEqual({ title: copy.connection.not_connected.title, body: copy.connection.not_connected.body });
    expect(connectionNoticeOf("not_connected", "server")).toEqual(connectionNoticeOf("not_connected", undefined));
    expect(connectionNoticeOf("needs_reentry", "cloud")).toEqual({ title: copy.connection.needs_reentry.title, body: copy.connection.needs_reentry.body });
  });
});
