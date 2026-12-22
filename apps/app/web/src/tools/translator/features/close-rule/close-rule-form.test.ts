import { describe, expect, it } from "vitest";
import { initialEditRules, selectFieldForEdit, type SavedCloseRule } from "./close-rule-form.ts";

const FIELDS = [
  { name: "優先度", options: ["高", "低"] },
  { name: "Status", options: ["Todo", "Doing", "Done", "Verified"] },
];
const RULE_DONE: SavedCloseRule = { statusField: "Status", closedStatuses: ["Done"] };

describe("initialEditRules (D-6)", () => {
  it("form = quy tắc đang lưu, không theo gợi ý; không tên lạ thì không cảnh báo", () => {
    expect(initialEditRules(FIELDS, RULE_DONE)).toEqual({ form: { field: "Status", closed: ["Done"] }, stale: null });
  });
  it("cột theo thứ tự của GitHub, không theo thứ tự đang lưu", () => {
    expect(initialEditRules(FIELDS, { statusField: "Status", closedStatuses: ["Verified", "Done"] }).form).toEqual({ field: "Status", closed: ["Done", "Verified"] });
  });
  it("không dùng field → field null, không cảnh báo", () => {
    expect(initialEditRules(FIELDS, { statusField: null, closedStatuses: [] })).toEqual({ form: { field: null, closed: [] }, stale: null });
    expect(initialEditRules([], { statusField: null, closedStatuses: [] })).toEqual({ form: { field: null, closed: [] }, stale: null });
  });
  it("field đang lưu không còn trên board → không field nào, cảnh báo field (so đúng chữ)", () => {
    expect(initialEditRules(FIELDS, { statusField: "Trạng thái", closedStatuses: ["Done"] })).toEqual({
      form: { field: null, closed: [] },
      stale: { kind: "field", field: "Trạng thái" },
    });
    expect(initialEditRules(FIELDS, { statusField: "status", closedStatuses: ["Done"] }).stale).toEqual({ kind: "field", field: "status" });
  });
  it("cột đang lưu không còn trong field → bỏ khỏi form, cảnh báo theo thứ tự đang lưu", () => {
    const fields = [{ name: "Status", options: ["Todo", "Doing", "完了", "Verified"] }];
    expect(initialEditRules(fields, RULE_DONE)).toEqual({
      form: { field: "Status", closed: [] },
      stale: { kind: "options", field: "Status", options: ["Done"] },
    });
    expect(initialEditRules(FIELDS, { statusField: "Status", closedStatuses: ["Xong", "Verified", "Cũ"] })).toEqual({
      form: { field: "Status", closed: ["Verified"] },
      stale: { kind: "options", field: "Status", options: ["Xong", "Cũ"] },
    });
  });
  it("so cột theo chuẩn hoá của poll (NFKC + trim + thường); form dùng tên hiện có trên GitHub", () => {
    expect(initialEditRules(FIELDS, { statusField: "Status", closedStatuses: [" done ", "ＶＥＲＩＦＩＥＤ"] })).toEqual({
      form: { field: "Status", closed: ["Done", "Verified"] },
      stale: null,
    });
  });
});

describe("selectFieldForEdit (UI-4)", () => {
  it("Không dùng field → { null, [] }", () => {
    expect(selectFieldForEdit(FIELDS, RULE_DONE, null)).toEqual({ field: null, closed: [] });
  });
  it("chọn lại field đang lưu → khôi phục cột đang lưu còn trên board", () => {
    expect(selectFieldForEdit(FIELDS, { statusField: "Status", closedStatuses: ["Done", "Cũ"] }, "Status")).toEqual({ field: "Status", closed: ["Done"] });
  });
  it("field khác → chưa cột nào (không chọn sẵn theo gợi ý)", () => {
    expect(selectFieldForEdit(FIELDS, RULE_DONE, "優先度")).toEqual({ field: "優先度", closed: [] });
  });
  it("tên không có trên board → không field", () => {
    expect(selectFieldForEdit(FIELDS, RULE_DONE, "Khác")).toEqual({ field: null, closed: [] });
  });
});
