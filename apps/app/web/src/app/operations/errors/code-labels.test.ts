import { describe, expect, it } from "vitest";
import { codeLabel, codeNote } from "./code-labels.ts";

describe("câu chữ cho mã lỗi (225)", () => {
  it("tra mã đầy đủ, rồi phần trước dấu hai chấm; mã lạ thì null", () => {
    expect(codeLabel("jira_failed:timeout", "external")).toBe("Jira không trả lời kịp");
    expect(codeLabel("jira_failed:dns", "external")).toBe("Không kết nối được tới Jira");
    expect(codeLabel("jira_failed:http_429", "external")).toBe("Jira bảo gọi chậm lại");
    expect(codeLabel("jira_failed:http_502", "external")).toBe("Jira báo lỗi 502");
    expect(codeLabel("jira_failed:gi_do", "external")).toBe("Gọi Jira không được");
    expect(codeLabel("github_failed:la", "external")).toBe("Gọi GitHub không được");
    expect(codeLabel("jira_check_failed:too_many_issues", "input")).toBe("Jira trả nhiều dữ liệu hơn giới hạn của app");
    expect(codeLabel("jira_read_failed:too_large", "input")).toBe("Jira trả nhiều dữ liệu hơn giới hạn của app");
    expect(codeLabel("needs_reentry", "input")).toBe("Token Jira đã lưu không dùng được nữa");
    expect(codeLabel("poll_partial", "system")).toBe("App quét GitHub không trọn");
    expect(codeLabel("http_503", "system")).toBe("App gặp lỗi ngoài dự tính");
    expect(codeLabel("jira_check_failed:la", "input")).toBeNull();
    expect(codeLabel("ma_la", "input")).toBeNull();
    expect(codeLabel("constructor", "input")).toBeNull();
  });
  it("key AI chung (hệ ngoài) khác key AI riêng (thao tác)", () => {
    expect(codeLabel("ai_failed:key_rejected", "external")).toBe("Key AI chung bị từ chối");
    expect(codeLabel("ai_failed:key_rejected", "input")).toBe("Key AI riêng bị từ chối");
    expect(codeLabel("ai_failed:access_denied", "input")).toBe("Key AI riêng thiếu quyền");
    expect(codeLabel("ai_failed:rate_limited", "external")).toBe("Key AI chung bị giới hạn hoặc hết hạn mức");
    expect(codeLabel("ai_failed:la", "external")).toBe("Gọi AI không được");
    expect(codeLabel("ai_failed", "system")).toBe("App không soạn được yêu cầu cho AI");
    expect(codeLabel("translate_failed:key_rejected", "input")).toBe("Key AI riêng bị từ chối");
    expect(codeLabel("translate_failed:rate_limited", "input")).toBe("Key AI riêng bị giới hạn hoặc hết hạn mức");
  });
  it("câu thêm của lỗi trang web", () => {
    expect(codeNote("promise_rejected", "web")).toBe("Có thể do tiện ích trình duyệt.");
    expect(codeNote("promise_rejected", "pages-abc.js:1:2")).toBeNull();
    expect(codeNote("asset_failed", "web")).toBe("Thường do tab mở từ bản cũ. Tải lại trang là hết.");
    expect(codeNote("render_failed", "web")).toBeNull();
  });
});
