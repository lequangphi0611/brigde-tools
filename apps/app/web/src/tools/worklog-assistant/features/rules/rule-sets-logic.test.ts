import { describe, expect, it } from "vitest";
import {
  parseRuleSetDetailResponse,
  parseRuleSetsResponse,
  ruleSetOpOutcomeOf,
  ruleSetQueryKey,
  ruleSetsQueryKey,
  type RuleSetSummaryDto,
} from "./api.ts";
import { activeSetIdOf, MAX_RULE_SETS, nameErrorText, rulesPageStateOf, setBarModel, setOpErrorOf, setParamOf, suggestedSetName } from "./rule-sets-logic.ts";

const AT = "2026-12-11T03:00:00.000Z";
const s = (id: number, name: string, active = false, version: number | null = 1): RuleSetSummaryDto => ({
  id,
  name,
  active,
  version,
  savedAt: version === null ? null : AT,
});
const SET1 = s(1, "Bộ rule 1", true, 2);
const SET2 = s(2, "Dự án ngoài giờ");

describe("094 AC-12 ?set", () => {
  it("vắng → bộ đang dùng; số nguyên dương (chuỗi hoặc số do bộ phân tích search) → id; còn lại → không tìm thấy", () => {
    expect(setParamOf(undefined)).toEqual({ kind: "active" });
    expect(setParamOf(5)).toEqual({ kind: "id", id: 5 });
    expect(setParamOf("12")).toEqual({ kind: "id", id: 12 });
    for (const bad of ["abc", "", "0", "05", "-1", "1.5", 1.5, 0, true, "1e3", "9".repeat(16)]) expect(setParamOf(bad), String(bad)).toEqual({ kind: "invalid" });
  });
});

describe("094 trạng thái trang", () => {
  const base = { listReady: false, listFailed: false, detailReady: false, detailFailed: false, detailNotFound: false };
  it("cần cả danh sách và chi tiết; 404 lần tải đầu → not_found; đã có dữ liệu thì lỗi nền không đổi trang", () => {
    expect(rulesPageStateOf(base)).toBe("loading");
    expect(rulesPageStateOf({ ...base, listReady: true })).toBe("loading");
    expect(rulesPageStateOf({ ...base, listReady: true, detailReady: true })).toBe("ready");
    expect(rulesPageStateOf({ ...base, listReady: true, detailReady: true, detailFailed: true, detailNotFound: true })).toBe("ready");
    expect(rulesPageStateOf({ ...base, detailFailed: true, detailNotFound: true })).toBe("not_found");
    expect(rulesPageStateOf({ ...base, listFailed: true })).toBe("load_error");
    expect(rulesPageStateOf({ ...base, listReady: true, detailFailed: true })).toBe("load_error");
  });
  it("bộ đang dùng của danh sách", () => {
    expect(activeSetIdOf([SET2, SET1])).toBe(1);
    expect(activeSetIdOf([])).toBeNull();
  });
});

describe("094 thanh chọn bộ", () => {
  it("xem bộ đang dùng khi còn bộ khác: badge, không 'Dùng bộ này', Xoá bộ vô hiệu + lý do", () => {
    const m = setBarModel({ sets: [SET1, SET2], viewedId: 1, viewedName: null, gone: false });
    expect(m.options).toEqual([
      { value: "1", text: "Bộ rule 1 (đang dùng)", disabled: false },
      { value: "2", text: "Dự án ngoài giờ", disabled: false },
    ]);
    expect(m).toMatchObject({ viewedActive: true, showActivate: false, deleteDisabled: true, deleteHint: true, renameDisabled: false, full: false, onlySet: false });
    expect(m.note).toBe("Bộ đang dùng là bộ Worklog Assistant dùng để soạn nháp log work.");
  });

  it("xem bộ khác: 'Dùng bộ này', Xoá bộ bật, câu nêu bộ đang dùng; bộ duy nhất xoá được, không lý do", () => {
    const m = setBarModel({ sets: [SET1, SET2], viewedId: 2, viewedName: null, gone: false });
    expect(m).toMatchObject({ viewedActive: false, showActivate: true, deleteDisabled: false, deleteHint: false });
    expect(m.note).toBe("Bộ này chưa được dùng. Bộ đang dùng: Bộ rule 1.");
    const only = setBarModel({ sets: [SET1], viewedId: 1, viewedName: null, gone: false });
    expect(only).toMatchObject({ viewedActive: true, deleteDisabled: false, deleteHint: false, onlySet: true });
  });

  it("bộ đang xem đã bị xoá (lưu gặp 404 hoặc không còn trong danh sách): mục '(đã xoá)' vô hiệu, ẩn 'Dùng bộ này', Đổi tên / Xoá bộ vô hiệu", () => {
    const m = setBarModel({ sets: [SET1], viewedId: 2, viewedName: "Dự án ngoài giờ", gone: true });
    expect(m.options).toEqual([
      { value: "1", text: "Bộ rule 1 (đang dùng)", disabled: false },
      { value: "2", text: "Dự án ngoài giờ (đã xoá)", disabled: true },
    ]);
    expect(m).toMatchObject({ viewedDeleted: true, viewedActive: false, showActivate: false, renameDisabled: true, deleteDisabled: true, note: null });
    // Lưu gặp 404 trước khi danh sách tải lại: vẫn một mục cho bộ đó.
    expect(setBarModel({ sets: [SET1, SET2], viewedId: 2, viewedName: "x", gone: true }).options.map((o) => o.text)).toEqual(["Bộ rule 1 (đang dùng)", "Dự án ngoài giờ (đã xoá)"]);
  });

  it("đủ 10 bộ: Bộ mới vô hiệu", () => {
    const ten = Array.from({ length: MAX_RULE_SETS }, (_, i) => s(i + 1, `B${i + 1}`, i === 0));
    expect(setBarModel({ sets: ten, viewedId: 1, viewedName: null, gone: false }).full).toBe(true);
    expect(setBarModel({ sets: ten.slice(1), viewedId: 2, viewedName: null, gone: false }).full).toBe(false);
  });

  it("tên gợi ý: Bộ rule N (N = số bộ + 1), tăng tới khi không trùng (không phân biệt hoa thường)", () => {
    expect(suggestedSetName([])).toBe("Bộ rule 1");
    expect(suggestedSetName([SET1])).toBe("Bộ rule 2");
    expect(suggestedSetName([SET1, s(2, "bộ rule 3")])).toBe("Bộ rule 4");
  });
});

describe("094 lỗi tên, lỗi thao tác", () => {
  it("lỗi tên theo mã ra đúng câu", () => {
    expect(nameErrorText("required")).toBe("Nhập tên bộ rule.");
    expect(nameErrorText("too_long")).toBe("Dài quá 100 ký tự.");
    expect(nameErrorText("invalid_text")).toBe("Có ký tự điều khiển không hợp lệ: xoá rồi gõ lại.");
    expect(nameErrorText("duplicate_name")).toBe("Đã có bộ rule tên này (không phân biệt chữ hoa, chữ thường).");
    expect(nameErrorText("x")).toBe("Tên không hợp lệ.");
  });

  it("lỗi thao tác: too_many dùng max; 404 kèm link (trừ xoá: coi như xong); app_error theo thao tác", () => {
    expect(setOpErrorOf("new", { kind: "too_many_rule_sets", max: 10 })).toEqual({ code: "too_many_rule_sets", text: "Đã đủ 10 bộ rule. Xoá bớt một bộ rồi tạo lại.", openActive: false });
    expect(setOpErrorOf("delete", { kind: "rule_set_active" })).toEqual({ code: "rule_set_active", text: "Bộ này vừa thành bộ đang dùng. Dùng bộ khác trước rồi xoá.", openActive: false });
    expect(setOpErrorOf("rename", { kind: "not_found" })).toEqual({ code: "not_found", text: "Bộ rule này không còn: có thể đã bị xoá ở nơi khác.", openActive: true });
    expect(setOpErrorOf("delete", { kind: "not_found" })).toBeNull();
    expect(setOpErrorOf("activate", { kind: "app_error" })?.text).toBe("Không đặt được bộ đang dùng. App không phản hồi: kiểm tra app còn chạy rồi thử lại.");
    expect(setOpErrorOf("new", { kind: "name_error", code: "required" })).toBeNull();
    expect(setOpErrorOf("new", { kind: "ok", value: 1 })).toBeNull();
  });
});

describe("094 D-6 phản hồi API /rule-sets", () => {
  it("query key bắt đầu bằng id tool; chi tiết nằm dưới khoá danh sách", () => {
    expect(ruleSetsQueryKey).toEqual(["worklog-assistant", "rule-sets"]);
    expect(ruleSetQueryKey(3)).toEqual(["worklog-assistant", "rule-sets", 3]);
  });

  it("danh sách, chi tiết; sai dạng → undefined", () => {
    expect(parseRuleSetsResponse({ ruleSets: [SET1, SET2] })).toEqual([SET1, SET2]);
    expect(parseRuleSetsResponse({ ruleSets: [{ ...SET1, version: null }] })).toBeUndefined();
    expect(parseRuleSetsResponse({ ruleSets: [{ ...SET1, active: "true" }] })).toBeUndefined();
    expect(parseRuleSetsResponse({})).toBeUndefined();
    const d = { ...s(2, "X", false, null), rows: [], instruction: "" };
    expect(parseRuleSetDetailResponse({ ruleSet: d })).toEqual(d);
    expect(parseRuleSetDetailResponse({ ruleSet: { ...d, instruction: null } })).toBeUndefined();
  });

  it("thao tác: thành công theo mã + thân; lỗi tên, trùng, đủ bộ, đang dùng, 404; còn lại app_error", () => {
    const summary = (j: unknown) => (j as { ruleSet?: RuleSetSummaryDto }).ruleSet;
    expect(ruleSetOpOutcomeOf({ status: 201, json: { ruleSet: SET2 } }, 201, summary)).toEqual({ kind: "ok", value: SET2 });
    expect(ruleSetOpOutcomeOf({ status: 201, json: {} }, 201, summary)).toEqual({ kind: "app_error" });
    expect(ruleSetOpOutcomeOf({ status: 204, json: null }, 204, () => true)).toEqual({ kind: "ok", value: true });
    expect(ruleSetOpOutcomeOf({ status: 400, json: { error: "invalid_name", code: "too_long" } }, 201, summary)).toEqual({ kind: "name_error", code: "too_long" });
    expect(ruleSetOpOutcomeOf({ status: 409, json: { error: "duplicate_name" } }, 201, summary)).toEqual({ kind: "name_error", code: "duplicate_name" });
    expect(ruleSetOpOutcomeOf({ status: 409, json: { error: "too_many_rule_sets", max: 10 } }, 201, summary)).toEqual({ kind: "too_many_rule_sets", max: 10 });
    expect(ruleSetOpOutcomeOf({ status: 409, json: { error: "rule_set_active" } }, 204, () => true)).toEqual({ kind: "rule_set_active" });
    expect(ruleSetOpOutcomeOf({ status: 404, json: { error: "not_found" } }, 200, summary)).toEqual({ kind: "not_found" });
    for (const r of [null, { status: 400, json: { error: "invalid_input" } }, { status: 403, json: { error: "forbidden" } }, { status: 500, json: null }]) {
      expect(ruleSetOpOutcomeOf(r, 200, summary)).toEqual({ kind: "app_error" });
    }
  });
});
