import { describe, expect, it } from "vitest";
import { copyOutcomeOf, parseSharedRuleSetResponse, parseSharedRuleSetsResponse, sharedRuleSetQueryKey, sharedRuleSetsQueryKey } from "./api.ts";
import { copyErrorOf, copyNameSuggestion, detailViewOf, listStateOf, MAX_COPY_NAME, pageStateOfDetail } from "./shared-rules-logic.ts";

const AT = "2026-12-11T03:00:00.000Z";
const named = (...names: string[]) => names.map((name) => ({ name }));

describe("100 AC-11 copyNameSuggestion", () => {
  it("tên chưa trùng → giữ nguyên (đã trim, NFC)", () => {
    expect(copyNameSuggestion("Bộ rule 1", [])).toBe("Bộ rule 1");
    expect(copyNameSuggestion("  Bộ rule 1  ", named("Khác"))).toBe("Bộ rule 1");
    expect(copyNameSuggestion("Bộ rule", [])).toBe("Bộ rule");
  });

  it("trùng (không phân biệt hoa thường, NFC) → '(copy)', rồi '(copy 2)', '(copy 3)'…", () => {
    expect(copyNameSuggestion("Bộ rule 1", named("bộ RULE 1"))).toBe("Bộ rule 1 (copy)");
    expect(copyNameSuggestion("Bộ rule 1", named("Bộ rule 1"))).toBe("Bộ rule 1 (copy)");
    expect(copyNameSuggestion("Bộ rule 1", named("Bộ rule 1", "Bộ rule 1 (copy)"))).toBe("Bộ rule 1 (copy 2)");
    expect(copyNameSuggestion("Bộ rule 1", named("Bộ rule 1", "Bộ rule 1 (COPY)", "bộ rule 1 (copy 2)"))).toBe("Bộ rule 1 (copy 3)");
  });

  it("cắt tên gốc (theo code point) để cả chuỗi ≤ 100 ký tự", () => {
    const long = "Đ".repeat(100);
    expect(copyNameSuggestion(long, [])).toBe(long);
    const first = copyNameSuggestion(long, named(long));
    expect(first).toBe(`${"Đ".repeat(93)} (copy)`);
    expect([...first].length).toBe(MAX_COPY_NAME);
    const second = copyNameSuggestion(long, named(long, first));
    expect(second).toBe(`${"Đ".repeat(91)} (copy 2)`);
    expect([...second].length).toBe(MAX_COPY_NAME);
    // Emoji (2 đơn vị UTF-16) đếm một ký tự.
    const emoji = "😀".repeat(100);
    expect([...copyNameSuggestion(emoji, named(emoji))].length).toBe(MAX_COPY_NAME);
  });
});

describe("100 hộp Copy: kết quả và câu lỗi", () => {
  it("201 → copied; lỗi tên 400/409; 404; 409 too_many / share_changed / shared_content_invalid; còn lại app_error", () => {
    const ruleSet = { id: 9, name: "Bộ rule 1", active: true, version: 1, savedAt: AT };
    expect(copyOutcomeOf({ status: 201, json: { ruleSet } })).toEqual({ kind: "copied", ruleSet });
    expect(copyOutcomeOf({ status: 201, json: { ruleSet: { id: 9 } } })).toEqual({ kind: "app_error" });
    expect(copyOutcomeOf({ status: 400, json: { error: "invalid_name", code: "required" } })).toEqual({ kind: "name_error", code: "required" });
    expect(copyOutcomeOf({ status: 409, json: { error: "duplicate_name" } })).toEqual({ kind: "name_error", code: "duplicate_name" });
    expect(copyOutcomeOf({ status: 404, json: { error: "not_found" } })).toEqual({ kind: "not_found" });
    expect(copyOutcomeOf({ status: 409, json: { error: "too_many_rule_sets", max: 10 } })).toEqual({ kind: "too_many_rule_sets", max: 10 });
    expect(copyOutcomeOf({ status: 409, json: { error: "share_changed", current: { version: 3, name: "x", sharedAt: AT } } })).toEqual({ kind: "share_changed" });
    expect(copyOutcomeOf({ status: 409, json: { error: "shared_content_invalid" } })).toEqual({ kind: "shared_content_invalid" });
    expect(copyOutcomeOf({ status: 400, json: { error: "invalid_input" } })).toEqual({ kind: "app_error" });
    expect(copyOutcomeOf(null)).toEqual({ kind: "app_error" });
  });

  it("câu lỗi theo bảng copy; lỗi tên và 404 không có câu chung", () => {
    expect(copyErrorOf({ kind: "too_many_rule_sets", max: 10 })).toEqual({
      kind: "too_many_rule_sets",
      text: "Đã đủ 10 bộ rule. Xoá bớt một bộ ở trang Bộ rule log work rồi copy lại.",
    });
    expect(copyErrorOf({ kind: "share_changed" })?.text).toBe("Người share vừa cập nhật bộ này. Xem lại bản mới trước khi copy.");
    expect(copyErrorOf({ kind: "shared_content_invalid" })?.text).toBe(
      "Bộ này có nội dung không còn hợp lệ theo luật hiện tại nên không copy được. Báo người share lưu lại bộ rồi share lại.",
    );
    expect(copyErrorOf({ kind: "app_error" })?.text).toBe("Không copy được bộ rule. App không phản hồi: kiểm tra app còn chạy rồi thử lại.");
    expect(copyErrorOf({ kind: "name_error", code: "required" })).toBeNull();
    expect(copyErrorOf({ kind: "not_found" })).toBeNull();
  });
});

describe("100 trạng thái trang", () => {
  it("chi tiết: 404 thắng dữ liệu cũ; lỗi khác khi đã có dữ liệu thì giữ; gone là ready", () => {
    expect(detailViewOf({ hasData: true, gone: true, isError: true })).toEqual({ kind: "gone" });
    expect(detailViewOf({ hasData: true, gone: false, isError: true })).toEqual({ kind: "ready" });
    expect(detailViewOf({ hasData: false, gone: false, isError: true })).toEqual({ kind: "error" });
    expect(detailViewOf({ hasData: false, gone: false, isError: false })).toEqual({ kind: "loading" });
    expect(pageStateOfDetail({ kind: "gone" })).toBe("ready");
    expect(pageStateOfDetail({ kind: "error" })).toBe("error");
    expect(pageStateOfDetail({ kind: "loading" })).toBe("loading");
  });

  it("danh sách", () => {
    expect(listStateOf({ hasData: true, isError: true })).toBe("ready");
    expect(listStateOf({ hasData: false, isError: true })).toBe("error");
    expect(listStateOf({ hasData: false, isError: false })).toBe("loading");
  });

  it("khoá chi tiết bắt đầu bằng khoá danh sách; parse danh sách và chi tiết", () => {
    expect(sharedRuleSetQueryKey(4).slice(0, 2)).toEqual([...sharedRuleSetsQueryKey]);
    const summary = { id: 4, name: "Bộ rule 1", ownerName: "mai", version: 2, sharedAt: AT, projectCount: 0 };
    expect(parseSharedRuleSetsResponse({ sharedRuleSets: [summary] })).toEqual([summary]);
    expect(parseSharedRuleSetsResponse({ sharedRuleSets: [{ ...summary, version: 0 }] })).toBeUndefined();
    expect(parseSharedRuleSetResponse({ sharedRuleSet: { ...summary, rows: [], instruction: "" } })).toEqual({ ...summary, rows: [], instruction: "" });
    expect(parseSharedRuleSetResponse({ sharedRuleSet: summary })).toBeUndefined();
  });
});
