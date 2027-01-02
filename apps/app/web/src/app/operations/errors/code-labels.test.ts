import { describe, expect, it } from "vitest";
import { codeLabel, codeNote } from "./code-labels.ts";

describe("câu chữ cho mã lỗi (225)", () => {
  it("tra mã đầy đủ, rồi phần trước dấu hai chấm; mã lạ thì null", () => {
    expect(codeLabel("jira_failed:timeout", "external", "todo")).toBe("Jira không trả lời kịp");
    expect(codeLabel("jira_failed:dns", "external", "todo")).toBe("Không kết nối được tới Jira");
    expect(codeLabel("jira_failed:http_429", "external", "todo")).toBe("Jira bảo gọi chậm lại");
    expect(codeLabel("jira_failed:http_502", "external", "todo")).toBe("Jira báo lỗi 502");
    expect(codeLabel("jira_failed:gi_do", "external", "todo")).toBe("Gọi Jira không được");
    expect(codeLabel("github_failed:la", "external", "todo")).toBe("Gọi GitHub không được");
    expect(codeLabel("jira_check_failed:too_many_issues", "input", "todo")).toBe("Jira trả nhiều dữ liệu hơn giới hạn của app");
    expect(codeLabel("jira_read_failed:too_large", "input", "todo")).toBe("Jira trả nhiều dữ liệu hơn giới hạn của app");
    expect(codeLabel("not_a_workday", "input", "todo")).toBe("Ngày này không phải ngày làm việc");
    expect(codeLabel("needs_reentry", "input", "todo")).toBe("Token Jira đã lưu không dùng được nữa");
    expect(codeLabel("poll_partial", "system", "todo")).toBe("App quét GitHub không trọn");
    expect(codeLabel("http_503", "system", "todo")).toBe("App gặp lỗi ngoài dự tính");
    expect(codeLabel("jira_check_failed:la", "input", "todo")).toBeNull();
    expect(codeLabel("ma_la", "input", "todo")).toBeNull();
    expect(codeLabel("constructor", "input", "todo")).toBeNull();
  });
  it("tự log và dời, hoàn tác dòng đã log (204, 206, 207)", () => {
    expect(codeLabel("auto_log_failed", "system", "worklog-assistant")).toBe("App không tự log được theo lịch");
    expect(codeLabel("worklog_changed", "input", "worklog-assistant")).toBe("Dòng log trên Jira đã đổi ngày");
    expect(codeLabel("undo_expired", "input", "worklog-assistant")).toBe("Hoàn tác tự log khi đã quá hạn");
  });
  it("thông báo việc nặng không gửi được (227)", () => {
    expect(codeLabel("notice_failed", "system", "app")).toBe("Không hiện được thông báo trên máy chạy app");
  });
  it("không dọn được dữ liệu cũ (230)", () => {
    expect(codeLabel("cleanup_failed", "system", "translator")).toBe("App không dọn được dữ liệu cũ");
  });
  it("hoàn tác, chuyển ngày và lịch tự log", () => {
    expect(codeLabel("invalid_time", "input", "worklog-assistant")).toBe("Giờ đặt không hợp lệ");
    expect(["nothing_to_undo", "result_not_found", "worklog_restricted", "invalid_threshold", "duplicate_weekday", "no_days"].map((c) => codeLabel(c, "input", "worklog-assistant"))).toEqual([
      "Không còn dòng nào để hoàn tác",
      "Không còn thấy kết quả tự log",
      "Worklog bị giới hạn người xem nên không chuyển được",
      "Số giờ tối thiểu để tự log ngoài khoảng cho phép",
      "Lịch tự log bị lặp ngày trong tuần",
      "Lịch tự log chưa chọn ngày nào",
    ]);
  });
  it("key AI chung (hệ ngoài) khác key AI riêng (thao tác)", () => {
    expect(codeLabel("ai_failed:key_rejected", "external", "todo")).toBe("Key AI chung bị từ chối");
    expect(codeLabel("ai_failed:key_rejected", "input", "todo")).toBe("Key AI riêng bị từ chối");
    expect(codeLabel("ai_failed:access_denied", "input", "todo")).toBe("Key AI riêng thiếu quyền");
    expect(codeLabel("ai_failed:rate_limited", "external", "todo")).toBe("Key AI chung bị giới hạn hoặc hết hạn mức");
    expect(codeLabel("ai_failed:la", "external", "todo")).toBe("Gọi AI không được");
    expect(codeLabel("ai_failed", "system", "todo")).toBe("App không soạn được yêu cầu cho AI");
    expect(codeLabel("translate_failed:key_rejected", "input", "todo")).toBe("Key AI riêng bị từ chối");
    expect(codeLabel("translate_failed:rate_limited", "input", "todo")).toBe("Key AI riêng bị giới hạn hoặc hết hạn mức");
  });
  it("chưa kết nối: Slack ở Slack Catchup, còn lại là Jira", () => {
    expect(codeLabel("not_connected", "input", "slack-catchup")).toBe("Chưa kết nối Slack");
    expect(codeLabel("not_connected", "input", "worklog-assistant")).toBe("Chưa kết nối Jira");
    expect(codeLabel("jira_url_not_set", "input", "slack-catchup")).toBe("Chưa kết nối Jira");
  });
  it("câu thêm của lỗi trang web", () => {
    expect(codeNote("promise_rejected", "web")).toBe("Có thể do tiện ích trình duyệt.");
    expect(codeNote("promise_rejected", "pages-abc.js:1:2")).toBeNull();
    expect(codeNote("asset_failed", "web")).toBe("Thường do tab mở từ bản cũ. Tải lại trang là hết.");
    expect(codeNote("render_failed", "web")).toBeNull();
  });
});

describe("không rõ loại lỗi (234)", () => {
  it("mã key AI không nói là key riêng hay chung; mã khác giữ nguyên chữ", () => {
    expect(codeLabel("ai_failed:key_rejected", null, "translator")).toBe("Key AI bị từ chối");
    expect(codeLabel("ai_failed:rate_limited", null, "translator")).toBe("Key AI bị giới hạn hoặc hết hạn mức");
    expect(codeLabel("ai_failed:ma_la", null, "translator")).toBeNull();
    expect(codeLabel("jira_check_failed:unauthorized", null, "worklog-assistant")).toBe("Jira không nhận token");
  });
});
