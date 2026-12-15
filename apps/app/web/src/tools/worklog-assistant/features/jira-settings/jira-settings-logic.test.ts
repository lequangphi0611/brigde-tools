import { describe, expect, it } from "vitest";
import { parseJiraLinks, removeLinkOutcomeOf, type JiraLinkRow } from "./api.ts";
import { copy } from "./jira-settings-copy.ts";
import {
  canCheck,
  checkResultView,
  flavorFromCheck,
  isFlavorUnsaved,
  isUnsaved,
  linkNameView,
  linksState,
  linkTokenBadge,
  removeDialogText,
  removeErrorView,
  sortLinks,
  urlError,
} from "./jira-settings-logic.ts";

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
      attrs: { "data-kind": "ok", "data-pat": "supported", "data-flavor": "server" },
    });
  });
  it("ok/unsupported: warning, role status", () => {
    const u = checkResultView({ kind: "ok", version: "8.13.5", pat: "unsupported" }, AT, false);
    expect([u.tone, u.role, u.title, u.attrs]).toEqual([
      "warning",
      "status",
      "Jira 8.13.5 chưa có Personal Access Token",
      { "data-kind": "ok", "data-pat": "unsupported", "data-flavor": "server" },
    ]);
    expect(u.body[0]).toContain("cần Jira 8.14 trở lên");
  });
  it("102 AC-13 ok/cloud: success, role status, data-flavor cloud, không còn câu \"không thuộc phạm vi\"", () => {
    const c = checkResultView({ kind: "ok", version: "1001.0.0-SNAPSHOT", pat: "cloud" }, AT, false);
    expect(c).toEqual({
      tone: "success",
      role: "status",
      title: "Kết nối được Jira Cloud",
      body: ["Mọi người kết nối bằng email tài khoản Atlassian và API token của chính mình. Ô Loại Jira đã được chọn sẵn là Jira Cloud.", TIME],
      attrs: { "data-kind": "ok", "data-pat": "cloud", "data-flavor": "cloud" },
    });
    expect(JSON.stringify(c)).not.toContain("không thuộc phạm vi");
    expect(JSON.stringify(copy)).not.toContain("không thuộc phạm vi");
  });
  it("auth_required: default, role status, không data-pat/data-flavor; 102 thêm dòng nhắc chọn tay trước dòng giờ", () => {
    const v = checkResultView({ kind: "auth_required" }, AT, false);
    expect([v.tone, v.role, v.title, v.attrs]).toEqual(["default", "status", "Máy chủ trả lời nhưng cần đăng nhập", { "data-kind": "auth_required" }]);
    const manual = "App không nhận ra loại Jira khi máy chủ cần đăng nhập: tự chọn Loại Jira ở trên trước khi lưu.";
    expect(v.body.slice(-2)).toEqual([manual, TIME]);
    expect(v.lineTestIds).toEqual({ [manual]: "worklog-jira-flavor-manual" });
    expect(checkResultView({ kind: "auth_required" }, AT, true).body.slice(-3)).toEqual(["Địa chỉ vừa kiểm tra chưa được lưu.", manual, TIME]);
    expect(checkResultView({ kind: "not_jira" }, AT, false).lineTestIds).toBeUndefined();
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

describe("102 AC-13 Loại Jira ở Cài đặt Jira", () => {
  it("chọn sẵn loại từ kết quả Kiểm tra ok; kết quả khác ok không chọn", () => {
    expect(flavorFromCheck({ kind: "ok", version: "1001.0.0", pat: "cloud" })).toBe("cloud");
    expect(flavorFromCheck({ kind: "ok", version: "9.12.0", pat: "supported" })).toBe("server");
    expect(flavorFromCheck({ kind: "ok", version: "8.13.5", pat: "unsupported" })).toBe("server");
    for (const o of [{ kind: "auth_required" }, { kind: "redirect" }, { kind: "not_jira" }, { kind: "http", status: 404 }, { kind: "app_error" }] as const) {
      expect(flavorFromCheck(o)).toBeNull();
    }
    expect(flavorFromCheck({ kind: "unreachable", reason: "dns" })).toBeNull();
  });
  it("câu chưa lưu khi loại đang chọn khác loại đang lưu", () => {
    expect(isFlavorUnsaved("cloud", "server")).toBe(true);
    expect(isFlavorUnsaved("server", "cloud")).toBe(true);
    expect(isFlavorUnsaved("cloud", "cloud")).toBe(false);
  });
  it("copy nguyên văn mục UI", () => {
    expect(copy.flavor.legend).toBe("Loại Jira");
    expect(copy.flavor.names).toEqual({ server: "Jira Server/Data Center", cloud: "Jira Cloud" });
    expect(copy.flavor.hint).toBe("Đổi loại Jira thì mọi người phải nhập lại thông tin đăng nhập Jira.");
    expect(copy.flavor.unsaved).toBe("Loại đang chọn chưa được lưu. Bấm “Lưu địa chỉ” để áp dụng.");
    expect(copy.savedFlavorLabel).toBe("Loại Jira đang lưu");
  });
});

describe("089 AC-13 câu gợi ý đổi địa chỉ", () => {
  it("nguyên văn spec", () => {
    expect(copy.urlChangeHint).toBe("Đổi địa chỉ thì mọi người phải nhập lại token Jira: app không gửi token đã lưu tới địa chỉ mới.");
  });
});

const row = (userId: number, username: string, over: Partial<JiraLinkRow> = {}): JiraLinkRow => ({
  userId,
  username,
  displayName: "Mai Nguyen (Jira)",
  linkedAt: "2026-12-11T02:00:00.000Z",
  token: "connected",
  ...over,
});

describe("089 AC-15 khối Liên kết Jira của thành viên", () => {
  it("trạng thái khối: loading / error / empty / list (giữ dữ liệu khi tải lại nền lỗi)", () => {
    expect(linksState(undefined, false)).toBe("loading");
    expect(linksState(undefined, true)).toBe("error");
    expect(linksState([], false)).toBe("empty");
    expect(linksState([row(1, "mai")], true)).toBe("list");
  });
  it("xếp theo username a→z, cùng tên theo id", () => {
    const sorted = sortLinks([row(3, "zed"), row(2, "an"), row(5, "mai"), row(4, "an")]);
    expect(sorted.map((r) => `${r.username}#${r.userId}`)).toEqual(["an#2", "an#4", "mai#5", "zed#3"]);
  });
  it("trạng thái token có chữ + tone; tên Jira null → chữ muted", () => {
    expect(linkTokenBadge("connected")).toEqual({ tone: "ok", text: "Đã kết nối" });
    expect(linkTokenBadge("needs_reentry")).toEqual({ tone: "warning", text: "Cần nhập lại" });
    expect(linkTokenBadge("not_connected")).toEqual({ tone: "neutral", text: "Chưa có token" });
    expect(linkNameView(null)).toEqual({ text: "Không có tên hiển thị", empty: true });
    expect(linkNameView("An Tran (Jira)")).toEqual({ text: "An Tran (Jira)", empty: false });
  });
  it("hộp gỡ: tiêu đề, thân theo displayName (null → đã liên kết)", () => {
    expect(removeDialogText({ username: "mai", displayName: "Mai Nguyen (Jira)" })).toEqual({
      title: "Gỡ liên kết Jira của mai?",
      body: "Tài khoản app mai sẽ không còn gắn với tài khoản Jira Mai Nguyen (Jira), và token đã lưu của người này cũng bị xoá. Người này phải kết nối Jira lại; lần lưu kế tiếp gắn với tài khoản Jira của token mới. Không hoàn tác được.",
    });
    expect(removeDialogText({ username: "#7", displayName: null }).body).toMatch(/^Tài khoản app #7 sẽ không còn gắn với tài khoản Jira đã liên kết, và /);
  });
  it("kết quả gỡ: 200 removed, 404 link_not_found, còn lại failed; câu lỗi theo mã", () => {
    expect(removeLinkOutcomeOf(200, { links: [] })).toBe("removed");
    expect(removeLinkOutcomeOf(404, { error: "link_not_found" })).toBe("link_not_found");
    expect(removeLinkOutcomeOf(404, null)).toBe("failed");
    expect(removeLinkOutcomeOf(403, { error: "forbidden" })).toBe("failed");
    expect(removeLinkOutcomeOf(null, null)).toBe("failed");
    expect(removeErrorView("removed")).toBeNull();
    expect(removeErrorView("failed")).toEqual({ error: "failed", message: "Không gỡ được liên kết, hãy thử lại." });
    expect(removeErrorView("link_not_found")).toEqual({ error: "link_not_found", message: "Liên kết này đã được gỡ trước đó. Danh sách đã tải lại." });
  });
  it("parseJiraLinks bỏ hàng sai dạng và trường lạ; thân sai dạng → null", () => {
    expect(parseJiraLinks({ links: [{ ...row(1, "mai"), jiraKey: "X", masked: "…WXYZ" }, { userId: "2" }, { ...row(3, "an"), token: "weird" }] })).toEqual([row(1, "mai")]);
    expect(parseJiraLinks({ links: [{ ...row(1, "mai"), displayName: 5 }] })).toEqual([row(1, "mai", { displayName: null })]);
    expect(parseJiraLinks({})).toBeNull();
    expect(parseJiraLinks(null)).toBeNull();
  });
});
