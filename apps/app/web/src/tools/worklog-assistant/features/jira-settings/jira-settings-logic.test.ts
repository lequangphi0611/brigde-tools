import { describe, expect, it } from "vitest";
import { canCheck, checkResultView, isUnsaved, urlError } from "./jira-settings-logic.ts";

const AT = new Date(2026, 11, 11, 9, 5);
const TIME = "Kiểm tra lúc 09:05.";

describe("088 AC-9/AC-14 câu lỗi địa chỉ", () => {
  it("invalid_jira_url theo reason; lạ hoặc lỗi mạng → failed", () => {
    expect(urlError("invalid_jira_url", "empty")).toEqual({ reason: "empty", message: "Nhập địa chỉ Jira." });
    expect(urlError("invalid_jira_url", "has_rest_path")).toEqual({ reason: "has_rest_path", message: "Bỏ phần /rest/…: nhập địa chỉ gốc của Jira, app tự thêm đường dẫn API." });
    expect(urlError("invalid_jira_url", "too_long").message).toBe("Địa chỉ Jira dài quá 2048 ký tự.");
    expect(urlError("invalid_jira_url", "constructor")).toEqual({ reason: "failed", message: "Không lưu được địa chỉ Jira, hãy thử lại." });
    expect(urlError("network", undefined)).toEqual({ reason: "failed", message: "Không lưu được địa chỉ Jira, hãy thử lại." });
  });
});

describe("088 AC-14 nút Kiểm tra", () => {
  it("vô hiệu khi ô trống sau trim", () => {
    expect(canCheck("")).toBe(false);
    expect(canCheck("   ")).toBe(false);
    expect(canCheck("jira.example.test")).toBe(true);
  });
  it("địa chỉ vừa kiểm tra khác địa chỉ đang lưu (so sau trim, bỏ / cuối)", () => {
    expect(isUnsaved("https://a.test/jira/", "https://a.test/jira")).toBe(false);
    expect(isUnsaved("  https://a.test  ", "https://a.test")).toBe(false);
    expect(isUnsaved("https://b.test", "https://a.test")).toBe(true);
    expect(isUnsaved("https://a.test", null)).toBe(true);
    expect(isUnsaved("https://A.TEST:443/jira", "https://a.test/jira")).toBe(false);
  });
});

describe("088 AC-11…AC-13 kết quả Kiểm tra", () => {
  it("ok/supported: success, role status, data-pat, có phiên bản", () => {
    const v = checkResultView({ kind: "ok", version: "9.12.0", pat: "supported" }, AT, false);
    expect(v).toEqual({
      tone: "success",
      role: "status",
      title: "Kết nối được Jira 9.12.0",
      body: ["Phiên bản này hỗ trợ Personal Access Token: mọi người kết nối Jira bằng token cá nhân được.", TIME],
      attrs: { "data-kind": "ok", "data-pat": "supported" },
    });
  });
  it("ok/unsupported và cloud: warning, role status", () => {
    const u = checkResultView({ kind: "ok", version: "8.13.5", pat: "unsupported" }, AT, false);
    expect([u.tone, u.role, u.title, u.attrs]).toEqual(["warning", "status", "Jira 8.13.5 chưa có Personal Access Token", { "data-kind": "ok", "data-pat": "unsupported" }]);
    expect(u.body[0]).toContain("cần Jira 8.14 trở lên");
    const c = checkResultView({ kind: "ok", version: "1001.0.0", pat: "cloud" }, AT, false);
    expect([c.tone, c.role, c.title]).toEqual(["warning", "status", "Đây là Jira Cloud, không thuộc phạm vi tool"]);
  });
  it("auth_required: default, role status, không data-pat", () => {
    const v = checkResultView({ kind: "auth_required" }, AT, false);
    expect([v.tone, v.role, v.title, v.attrs]).toEqual(["default", "status", "Máy chủ trả lời nhưng cần đăng nhập", { "data-kind": "auth_required" }]);
  });
  it("lỗi: error, role alert, data-status / data-reason", () => {
    const r = checkResultView({ kind: "redirect" }, AT, false);
    expect([r.tone, r.role, r.title, r.attrs]).toEqual(["error", "alert", "Địa chỉ chuyển hướng sang trang khác", { "data-kind": "redirect" }]);
    const h404 = checkResultView({ kind: "http", status: 404 }, AT, false);
    expect([h404.title, h404.attrs]).toEqual(["Không tìm thấy API của Jira (404)", { "data-kind": "http", "data-status": "404" }]);
    const h500 = checkResultView({ kind: "http", status: 500 }, AT, false);
    expect([h500.title, h500.body]).toEqual(["Máy chủ trả lỗi (HTTP 500)", ["Thử lại sau; nếu vẫn lỗi, báo người quản trị Jira.", TIME]]);
    expect(checkResultView({ kind: "not_jira" }, AT, false).title).toBe("Địa chỉ này không phải Jira");
    const tls = checkResultView({ kind: "unreachable", reason: "tls" }, AT, false);
    expect([tls.role, tls.title, tls.attrs]).toEqual(["alert", "Không kết nối được tới Jira", { "data-kind": "unreachable", "data-reason": "tls" }]);
    expect(tls.body[0]).toContain("NODE_EXTRA_CA_CERTS");
    for (const reason of ["timeout", "dns", "refused", "network"] as const) {
      expect(checkResultView({ kind: "unreachable", reason }, AT, false).body).toHaveLength(2);
    }
    const app = checkResultView({ kind: "app_error" }, AT, false);
    expect([app.tone, app.role, app.title, app.body, app.attrs]).toEqual(["error", "alert", "Không kiểm tra được", ["App không phản hồi. Kiểm tra app còn chạy rồi thử lại.", TIME], { "data-kind": "app_error" }]);
  });
  it("địa chỉ chưa lưu: thêm dòng ngay trước dòng giờ", () => {
    const v = checkResultView({ kind: "not_jira" }, AT, true);
    expect(v.body.slice(-2)).toEqual(["Địa chỉ vừa kiểm tra chưa được lưu.", TIME]);
  });
});
