import { describe, expect, it } from "vitest";
import { checkOutcomeOf, parseConnectionView, saveOutcomeOf, type JiraConnectionView } from "./api.ts";
import {
  badgeTone,
  blockLayout,
  blockState,
  canSave,
  checkNeedsReload,
  checkResultView,
  formMode,
  linkedNameView,
  savedNoteOf,
  saveErrorView,
} from "./connection-logic.ts";

const AT = new Date(2026, 11, 11, 9, 5);
const TIME = "Kiểm tra lúc 09:05.";
const LINK = { displayName: "Mai Nguyen (Jira)", linkedAt: "2026-12-11T02:00:00.000Z" };
const CONNECTED: JiraConnectionView = { state: "connected", masked: "…WXYZ", updatedAt: "2026-12-11T02:00:00.000Z", link: LINK };
const NEVER: JiraConnectionView = { state: "not_connected", link: null };
const LINKED_NO_TOKEN: JiraConnectionView = { state: "not_connected", link: LINK };
const REENTRY: JiraConnectionView = { state: "needs_reentry", reason: "jira_rejected", masked: "…WXYZ", updatedAt: "2026-12-11T02:00:00.000Z", link: LINK };

describe("089 trạng thái khối và chế độ form", () => {
  it("chưa có dữ liệu → loading/error; url_not_set → loading; còn lại theo state", () => {
    expect(blockState(undefined, false)).toBe("loading");
    expect(blockState(undefined, true)).toBe("error");
    expect(blockState({ kind: "url_not_set" }, false)).toBe("loading");
    expect(blockState({ kind: "view", view: CONNECTED }, true)).toBe("connected");
    expect(blockState({ kind: "view", view: REENTRY }, false)).toBe("needs_reentry");
  });
  it("form: new / replace / reentry; badge tone", () => {
    expect(formMode("not_connected")).toBe("new");
    expect(formMode("connected")).toBe("replace");
    expect(formMode("needs_reentry")).toBe("reentry");
    expect([badgeTone("not_connected"), badgeTone("connected"), badgeTone("needs_reentry")]).toEqual(["neutral", "ok", "warning"]);
  });
  it("nút lưu bật khi ô có chữ sau trim (dạng token do server kiểm)", () => {
    expect(canSave("")).toBe(false);
    expect(canSave("   ")).toBe(false);
    expect(canSave(" \t ")).toBe(false);
    expect(canSave("x")).toBe(true);
    expect(canSave("abc def ghi")).toBe(true);
  });
});

describe("089 thứ tự phần của khối", () => {
  it("chưa từng liên kết: mô tả, hướng dẫn mở sẵn trước câu liên kết, không dòng Token", () => {
    expect(blockLayout(NEVER)).toEqual({ description: true, linkNote: "unlinked", guide: "before_note", guideOpen: true, tokenFacts: false });
  });
  it("chưa kết nối nhưng còn liên kết: câu đã liên kết, hướng dẫn sau câu liên kết, đóng", () => {
    expect(blockLayout(LINKED_NO_TOKEN)).toEqual({ description: false, linkNote: "linked", guide: "after_note", guideOpen: false, tokenFacts: false });
  });
  it("đã kết nối: không hướng dẫn, có dòng Token", () => {
    expect(blockLayout(CONNECTED)).toEqual({ description: false, linkNote: "linked", guide: "none", guideOpen: false, tokenFacts: true });
  });
  it("cần nhập lại: hướng dẫn sau form, có dòng Token", () => {
    expect(blockLayout(REENTRY)).toEqual({ description: false, linkNote: "linked", guide: "after_form", guideOpen: false, tokenFacts: true });
  });
  it("tên Jira null → câu thay, data-empty", () => {
    expect(linkedNameView("Mai Nguyen (Jira)")).toEqual({ text: "Mai Nguyen (Jira)", empty: false });
    expect(linkedNameView(null)).toEqual({ text: "Đã liên kết (Jira không trả tên hiển thị)", empty: true });
  });
});

describe("089 AC-3/AC-4/AC-6/AC-7 câu lỗi khi Lưu", () => {
  it("câu đóng theo trạng thái lúc bấm Lưu", () => {
    expect(saveErrorView({ error: "identity_mismatch", stateAtSave: "connected" }).message).toBe(
      "Token này thuộc tài khoản Jira khác với tài khoản đã liên kết. Dán token của đúng tài khoản Jira đã liên kết; muốn đổi tài khoản, nhờ admin gỡ liên kết. Chưa lưu token mới, token đang lưu vẫn giữ nguyên.",
    );
    expect(saveErrorView({ error: "identity_mismatch", stateAtSave: "not_connected" }).message).toMatch(/ Chưa lưu token\.$/);
    expect(saveErrorView({ error: "identity_mismatch", stateAtSave: "needs_reentry" }).message).toMatch(/ Chưa lưu token\.$/);
  });
  it("invalid_token: aria-invalid; mã khác thì không", () => {
    const v = saveErrorView({ error: "invalid_token", stateAtSave: "not_connected" });
    expect(v).toEqual({
      message: "Token không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng. Chưa lưu token.",
      attrs: { "data-error": "invalid_token" },
      invalidInput: true,
    });
    expect(saveErrorView({ error: "identity_linked_elsewhere", stateAtSave: "not_connected" })).toEqual({
      message: "Tài khoản Jira này đã liên kết với một tài khoản app khác. Nhờ admin kiểm tra. Chưa lưu token.",
      attrs: { "data-error": "identity_linked_elsewhere" },
      invalidInput: false,
    });
    expect(saveErrorView({ error: "secret_store_unavailable", stateAtSave: "connected" }).message).toContain("kho bí mật");
    expect(saveErrorView({ error: "jira_url_not_set", stateAtSave: "not_connected" }).message).toContain("Tải lại trang");
    expect(saveErrorView({ error: "app_error", stateAtSave: "not_connected" }).message).toBe("App không phản hồi. Kiểm tra app còn chạy rồi thử lại. Chưa lưu token.");
  });
  it("jira_check_failed: \"<tiêu đề>. <thân> <câu đóng>\" + data-kind/status/reason", () => {
    expect(saveErrorView({ error: "jira_check_failed", check: { kind: "unauthorized" }, stateAtSave: "not_connected" })).toEqual({
      message: "Jira từ chối token (401). Token sai, đã hết hạn hoặc đã bị thu hồi. Kiểm tra lại token hoặc tạo token mới trên Jira. Chưa lưu token.",
      attrs: { "data-error": "jira_check_failed", "data-kind": "unauthorized" },
      invalidInput: false,
    });
    const http = saveErrorView({ error: "jira_check_failed", check: { kind: "http", status: 503 }, stateAtSave: "not_connected" });
    expect(http.attrs).toEqual({ "data-error": "jira_check_failed", "data-kind": "http", "data-status": "503" });
    expect(http.message).toBe("Jira trả lỗi (HTTP 503). Thử lại sau; nếu vẫn lỗi, báo admin. Chưa lưu token.");
    const t = saveErrorView({ error: "jira_check_failed", check: { kind: "unreachable", reason: "timeout" }, stateAtSave: "connected" });
    expect(t.attrs).toEqual({ "data-error": "jira_check_failed", "data-kind": "unreachable", "data-reason": "timeout" });
    expect(t.message).toBe(
      "Không kết nối được tới Jira. Quá 10 giây không có phản hồi. Thử lại sau; nếu vẫn lỗi, báo admin. Chưa lưu token mới, token đang lưu vẫn giữ nguyên.",
    );
    expect(saveErrorView({ error: "jira_check_failed", check: { kind: "forbidden" }, stateAtSave: "not_connected" }).message).toMatch(/^Jira từ chối quyền truy cập \(403\)\. Token có thể vẫn đúng\./);
    expect(saveErrorView({ error: "jira_check_failed", check: { kind: "http", status: 404 }, stateAtSave: "not_connected" }).message).toMatch(/^Không tìm thấy API của Jira \(404\)\./);
    expect(saveErrorView({ error: "jira_check_failed", check: { kind: "redirect" }, stateAtSave: "not_connected" }).message).toMatch(/^Jira chuyển hướng sang trang khác\./);
    expect(saveErrorView({ error: "jira_check_failed", check: { kind: "not_jira" }, stateAtSave: "not_connected" }).message).toMatch(/^Phản hồi không phải của Jira\./);
  });
  it("dòng đã lưu: thay token khi đã kết nối, còn lại đã kết nối Jira", () => {
    expect(savedNoteOf("connected")).toBe("Đã lưu token mới.");
    expect(savedNoteOf("not_connected")).toBe("Đã kết nối Jira.");
    expect(savedNoteOf("needs_reentry")).toBe("Đã kết nối Jira.");
  });
});

describe("089 AC-9…AC-11 kết quả Kiểm tra", () => {
  it("ok: success, role status, tên Jira; null → câu không tên", () => {
    expect(checkResultView({ kind: "result", result: { kind: "ok" }, connection: CONNECTED }, AT)).toEqual({
      tone: "success",
      role: "status",
      title: "Jira nhận token đã lưu",
      body: ["Token còn dùng được và vẫn thuộc tài khoản Mai Nguyen (Jira).", TIME],
      attrs: { "data-kind": "ok" },
    });
    const noName = checkResultView({ kind: "result", result: { kind: "ok" }, connection: { ...CONNECTED, link: { ...LINK, displayName: null } } }, AT);
    expect(noName?.body[0]).toBe("Token còn dùng được và vẫn thuộc tài khoản Jira đã liên kết.");
  });
  it("lỗi tạm: error, role alert, câu giữ token trước dòng giờ", () => {
    const t = checkResultView({ kind: "result", result: { kind: "unreachable", reason: "timeout" }, connection: CONNECTED }, AT);
    expect(t).toEqual({
      tone: "error",
      role: "alert",
      title: "Không kết nối được tới Jira",
      body: ["Quá 10 giây không có phản hồi. Thử lại sau; nếu vẫn lỗi, báo admin.", "Token đã lưu vẫn giữ nguyên.", TIME],
      attrs: { "data-kind": "unreachable", "data-reason": "timeout" },
    });
    const h = checkResultView({ kind: "result", result: { kind: "http", status: 503 }, connection: CONNECTED }, AT);
    expect([h?.title, h?.attrs]).toEqual(["Jira trả lỗi (HTTP 503)", { "data-kind": "http", "data-status": "503" }]);
    const f = checkResultView({ kind: "result", result: { kind: "forbidden" }, connection: CONNECTED }, AT);
    expect([f?.role, f?.title, f?.attrs]).toEqual(["alert", "Jira từ chối quyền truy cập (403)", { "data-kind": "forbidden" }]);
    const app = checkResultView({ kind: "app_error" }, AT);
    expect(app).toEqual({
      tone: "error",
      role: "alert",
      title: "App không phản hồi",
      body: ["Kiểm tra app còn chạy rồi thử lại.", "Token đã lưu vẫn giữ nguyên.", TIME],
      attrs: { "data-kind": "app_error" },
    });
  });
  it("401, identity_changed, 409 đua: không hiện kết quả, tải lại khối", () => {
    const rejected = { kind: "result", result: { kind: "unauthorized" }, connection: REENTRY } as const;
    const changed = { kind: "result", result: { kind: "identity_changed" }, connection: { ...REENTRY, reason: "identity_changed" } } as const;
    expect(checkResultView(rejected, AT)).toBeNull();
    expect(checkResultView(changed, AT)).toBeNull();
    expect(checkResultView({ kind: "stale" }, AT)).toBeNull();
    expect(checkNeedsReload(rejected)).toBe(true);
    expect(checkNeedsReload(changed)).toBe(true);
    expect(checkNeedsReload({ kind: "stale" })).toBe(true);
    expect(checkNeedsReload({ kind: "result", result: { kind: "ok" }, connection: CONNECTED })).toBe(true);
    expect(checkNeedsReload({ kind: "result", result: { kind: "http", status: 503 }, connection: CONNECTED })).toBe(false);
    expect(checkNeedsReload({ kind: "app_error" })).toBe(false);
  });
});

describe("089 ánh xạ phản hồi API (không ném, không giữ trường lạ)", () => {
  it("parseConnectionView giữ đúng trường đã biết; reason chỉ khi needs_reentry", () => {
    expect(parseConnectionView({ state: "not_connected", link: null })).toEqual({ state: "not_connected", link: null });
    expect(parseConnectionView({ ...REENTRY, extra: "x" })).toEqual(REENTRY);
    expect(parseConnectionView({ state: "connected", reason: "jira_rejected", link: LINK })).toEqual({ state: "connected", link: LINK });
    expect(parseConnectionView({ state: "connected", link: { linkedAt: "t" } })).toEqual({ state: "connected", link: { displayName: null, linkedAt: "t" } });
    expect(parseConnectionView({ state: "weird", link: null })).toBeNull();
    expect(parseConnectionView({ state: "connected" })).toBeNull();
    expect(parseConnectionView(null)).toBeNull();
  });
  it("saveOutcomeOf: 200, 422 kèm check, mã đã biết, còn lại app_error", () => {
    expect(saveOutcomeOf({ status: 200, json: CONNECTED })).toEqual({ ok: true, view: CONNECTED });
    expect(saveOutcomeOf({ status: 422, json: { error: "jira_check_failed", check: { kind: "unreachable", reason: "dns" } } })).toEqual({
      ok: false,
      error: "jira_check_failed",
      check: { kind: "unreachable", reason: "dns" },
    });
    expect(saveOutcomeOf({ status: 422, json: { error: "jira_check_failed", check: { kind: "nope" } } })).toEqual({ ok: false, error: "app_error" });
    expect(saveOutcomeOf({ status: 400, json: { error: "invalid_token" } })).toEqual({ ok: false, error: "invalid_token" });
    expect(saveOutcomeOf({ status: 409, json: { error: "identity_linked_elsewhere" } })).toEqual({ ok: false, error: "identity_linked_elsewhere" });
    expect(saveOutcomeOf({ status: 500, json: { error: "secret_store_unavailable" } })).toEqual({ ok: false, error: "secret_store_unavailable" });
    expect(saveOutcomeOf({ status: 400, json: { error: "invalid_input" } })).toEqual({ ok: false, error: "app_error" });
    expect(saveOutcomeOf({ status: 415, json: null })).toEqual({ ok: false, error: "app_error" });
    expect(saveOutcomeOf(null)).toEqual({ ok: false, error: "app_error" });
  });
  it("checkOutcomeOf: 200 kết quả, 409 đua → stale, còn lại app_error", () => {
    expect(checkOutcomeOf({ status: 200, json: { result: { kind: "ok" }, connection: CONNECTED } })).toEqual({ kind: "result", result: { kind: "ok" }, connection: CONNECTED });
    for (const error of ["not_connected", "needs_reentry", "jira_url_not_set"]) {
      expect(checkOutcomeOf({ status: 409, json: { error } })).toEqual({ kind: "stale" });
    }
    expect(checkOutcomeOf({ status: 403, json: { error: "forbidden" } })).toEqual({ kind: "app_error" });
    expect(checkOutcomeOf({ status: 200, json: { result: { kind: "http" }, connection: CONNECTED } })).toEqual({ kind: "app_error" });
    expect(checkOutcomeOf(null)).toEqual({ kind: "app_error" });
  });
});
