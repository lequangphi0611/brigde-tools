import { describe, expect, it } from "vitest";
import {
  cardLayout,
  checkLineView,
  emptyViewOf,
  goneNameOf,
  guideOpenOf,
  mayTakeFocus,
  parseCheck,
  parseView,
  saveErrorView,
  writeErrorOf,
  type CheckFailureDto,
  type ConnectionDto,
} from "./slack-connections-logic.ts";

const token = { tokenHint: "…AAAA", savedAt: "2026-12-10T01:23:00.000Z", checkedAt: "2026-12-10T01:23:00.000Z" };
const a = { workspaceId: 1, name: "A", host: "duan-a.slack.com" };
const none: ConnectionDto = { ...a, state: "not_connected" };
const connected: ConnectionDto = { ...a, ...token, state: "connected" };
const reentry = (reason: "slack_rejected" | "secret_unreadable"): ConnectionDto => ({ ...a, ...token, state: "needs_reentry", reason });
const b: ConnectionDto = { workspaceId: 2, name: "B", host: "duan-b.slack.com", state: "not_connected" };
const list = [connected, b];
const save = (check: CheckFailureDto) => saveErrorView({ code: "slack_check_failed", check, stateAtSave: "not_connected" }, none, list);
const checked = (failure: CheckFailureDto, at: ConnectionDto) => checkLineView({ kind: "checked", check: { ok: false, failure } }, at, list);

describe("174f đọc response", () => {
  it("parseView nhận ba trạng thái; sai dạng hay lý do lạ → null", () => {
    const view = { connections: [none, connected, reentry("slack_rejected")] };
    expect(parseView(view)).toEqual(view);
    for (const bad of [null, {}, { connections: [{ ...connected, tokenHint: 1 }] }, { connections: [{ ...reentry("slack_rejected"), reason: "la" }] }]) {
      expect(parseView(bad)).toBeNull();
    }
  });

  it("parseCheck: retryAfterSec và id vắng là null; lý do lạ → null", () => {
    expect(parseCheck({ reason: "slack_rate_limited" })).toEqual({ reason: "slack_rate_limited", retryAfterSec: null });
    expect(parseCheck({ reason: "workspace_mismatch", matchesWorkspaceId: null })).toEqual({ reason: "workspace_mismatch", matchesWorkspaceId: null });
    expect(parseCheck({ reason: "ly_do_la" })).toBeNull();
    expect(parseCheck({ reason: "scope_extra" })).toBeNull();
  });

  it("mạng, 5xx, mã lạ → failed; giữ riêng secret_store_unavailable", () => {
    expect(writeErrorOf(null)).toBe("failed");
    expect(writeErrorOf({ status: 500, json: { error: "internal" } })).toBe("failed");
    expect(writeErrorOf({ status: 418, json: { error: "ma_la" } })).toBe("failed");
    expect(writeErrorOf({ status: 500, json: { error: "secret_store_unavailable" } })).toBe("secret_store_unavailable");
    expect(writeErrorOf({ status: 404, json: { error: "workspace_not_found" } })).toBe("workspace_not_found");
  });
});

describe("174f trạng thái → phần hiện", () => {
  it("chưa kết nối, đã kết nối, đang thay, cần nhập lại", () => {
    expect(cardLayout(none, false)).toEqual({ facts: false, actions: null, form: "new" });
    expect(cardLayout(connected, false)).toEqual({ facts: true, actions: { check: true, replace: true }, form: null });
    expect(cardLayout(connected, true)).toEqual({ facts: true, actions: null, form: "replace" });
    expect(cardLayout(reentry("slack_rejected"), true)).toEqual({ facts: true, actions: { check: true, replace: false }, form: "reentry" });
    expect(cardLayout(reentry("secret_unreadable"), false).actions).toEqual({ check: false, replace: false });
  });

  it("hướng dẫn mở khi chưa có token nào; danh sách trống thì chưa chốt", () => {
    expect(guideOpenOf([none, b])).toBe(true);
    expect(guideOpenOf(list)).toBe(false);
    expect(guideOpenOf([reentry("slack_rejected")])).toBe(false);
    expect(guideOpenOf([])).toBeNull();
  });

  it("AC-17 chỉ admin thấy link Cài đặt Slack", () => {
    expect(emptyViewOf(true).settingsLink).toBe(true);
    expect(emptyViewOf(false).settingsLink).toBe(false);
  });
});

describe("174f focus và câu workspace bị gỡ", () => {
  it("chỉ lấy focus khi focus đang mất hoặc còn trong thẻ", () => {
    const card = { contains: (node: string) => node === "trong thẻ" };
    expect(mayTakeFocus(null, "body", card)).toBe(true);
    expect(mayTakeFocus("body", "body", null)).toBe(true);
    expect(mayTakeFocus("trong thẻ", "body", card)).toBe(true);
    expect(mayTakeFocus("ô token thẻ khác", "body", card)).toBe(false);
    expect(mayTakeFocus("ô token thẻ khác", "body", null)).toBe(false);
  });

  it("câu workspace bị gỡ ẩn khi workspace có lại (cùng id, hoặc thêm lại cùng địa chỉ)", () => {
    expect(goneNameOf(null, list)).toBeNull();
    expect(goneNameOf(none, [b])).toBe("A");
    expect(goneNameOf(none, list)).toBeNull();
    expect(goneNameOf(none, [{ ...none, workspaceId: 9 }, b])).toBeNull();
  });
});

describe("174f mã → câu", () => {
  it("câu đóng theo trạng thái lúc bấm lưu; failed không có câu đóng", () => {
    const at = (stateAtSave: ConnectionDto["state"]) => saveErrorView({ code: "token_invalid", stateAtSave }, none, list).message;
    expect(at("not_connected")).toMatch(/ Chưa lưu token\.$/);
    expect(at("connected")).toMatch(/ Token đang lưu vẫn giữ nguyên\.$/);
    expect(at("needs_reentry")).toMatch(/ Chưa lưu token mới\.$/);
    for (const code of ["failed", "not_connected"] as const) {
      expect(saveErrorView({ code, stateAtSave: "connected" }, none, list)).toEqual({ code: "failed", message: "Không lưu được token. Thử lại; vẫn lỗi thì báo admin.", invalid: false });
    }
  });

  it("workspace_mismatch: id không có trong danh sách thì nói ngoài danh sách", () => {
    expect(save({ reason: "workspace_mismatch", matchesWorkspaceId: 2 }).message).toContain("thuộc workspace “B”, không phải “A”");
    for (const id of [null, 99]) {
      expect(save({ reason: "workspace_mismatch", matchesWorkspaceId: id }).message).toContain("không có trong danh sách được phép");
      expect(checked({ reason: "workspace_mismatch", matchesWorkspaceId: id }, reentry("slack_rejected"))?.message).toContain("không có trong danh sách");
    }
  });

  it("retryAfterSec null; tên quyền không in được", () => {
    expect(save({ reason: "slack_rate_limited", retryAfterSec: null }).message).toContain("Chờ một lát rồi thử lại.");
    expect(save({ reason: "slack_rate_limited", retryAfterSec: 30 }).message).toContain("Chờ 30 giây");
    expect(save({ reason: "scope_extra", scopes: ["chat:write", "other", "other"] }).message).toContain("chỉ đọc: chat:write, quyền không rõ tên.");
  });

  it("kết quả kiểm: giữ nguyên theo trạng thái đang hiện; kết quả không còn đúng thì không vẽ", () => {
    expect(checked({ reason: "slack_error" }, connected)).toMatchObject({ result: "kept", message: expect.stringMatching(/Kết nối giữ nguyên\.$/) });
    expect(checked({ reason: "slack_error" }, reentry("slack_rejected"))?.message).toMatch(/Trạng thái vẫn là “Cần nhập lại”\.$/);
    expect(checked({ reason: "token_rejected" }, reentry("slack_rejected"))).toMatchObject({ result: "rejected", reason: "token_rejected" });
    expect(checked({ reason: "token_rejected" }, connected)).toBeNull();
    expect(checkLineView({ kind: "checked", check: { ok: true } }, reentry("slack_rejected"), list)).toBeNull();
    expect(checked({ reason: "slack_error" }, none)).toBeNull();
    expect(checkLineView({ kind: "gone" }, none, list)).toMatchObject({ result: "gone" });
    expect(checkLineView({ kind: "gone" }, connected, list)).toBeNull();
  });
});
