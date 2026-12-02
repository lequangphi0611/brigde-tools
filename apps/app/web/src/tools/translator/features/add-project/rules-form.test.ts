import { describe, expect, it } from "vitest";
import type { InspectFieldDto } from "./api.ts";
import { initialRules, rulesPayload, rulesSummary, selectField, toggleOption } from "./rules-form.ts";

const FIELDS: InspectFieldDto[] = [
  { name: "優先度", options: ["高", "低"] },
  { name: "Status", options: ["Todo", "In Progress", "Done", "Closed"] },
];
const SUGGEST = { statusField: "Status", closedStatuses: ["Done", "Closed"] };

describe("initialRules", () => {
  it("áp gợi ý của server", () => {
    expect(initialRules(FIELDS, SUGGEST)).toEqual({ field: "Status", closed: ["Done", "Closed"] });
  });
  it("không có gợi ý, hoặc field gợi ý không tồn tại → không dùng field", () => {
    expect(initialRules(FIELDS, { statusField: null, closedStatuses: [] })).toEqual({ field: null, closed: [] });
    expect(initialRules(FIELDS, { statusField: "Khác", closedStatuses: ["x"] })).toEqual({ field: null, closed: [] });
    expect(initialRules([], SUGGEST)).toEqual({ field: null, closed: [] });
  });
  it("bỏ option gợi ý không có trong field", () => {
    expect(initialRules(FIELDS, { statusField: "Status", closedStatuses: ["Done", "Nope"] }).closed).toEqual(["Done"]);
  });
});

describe("selectField", () => {
  it("field khác gợi ý: bỏ chọn hết", () => {
    expect(selectField(FIELDS, SUGGEST, "優先度")).toEqual({ field: "優先度", closed: [] });
  });
  it("quay lại field được gợi ý: áp lại gợi ý", () => {
    expect(selectField(FIELDS, SUGGEST, "Status")).toEqual({ field: "Status", closed: ["Done", "Closed"] });
  });
  it("null = không dùng field; tên lạ = không dùng field", () => {
    expect(selectField(FIELDS, SUGGEST, null)).toEqual({ field: null, closed: [] });
    expect(selectField(FIELDS, SUGGEST, "Lạ")).toEqual({ field: null, closed: [] });
  });
});

describe("toggleOption", () => {
  it("giữ thứ tự option của GitHub", () => {
    let f = selectField(FIELDS, SUGGEST, "Status");
    f = toggleOption(f, FIELDS, "Todo", true);
    expect(f.closed).toEqual(["Todo", "Done", "Closed"]);
    f = toggleOption(f, FIELDS, "Done", false);
    expect(f.closed).toEqual(["Todo", "Closed"]);
  });
  it("không field: không đổi", () => {
    const f = { field: null, closed: [] };
    expect(toggleOption(f, FIELDS, "Done", true)).toBe(f);
  });
});

describe("rulesPayload / rulesSummary", () => {
  it("không field → payload rỗng, tóm tắt mặc định", () => {
    const f = { field: null, closed: ["Done"] };
    expect(rulesPayload(f)).toEqual({ statusField: null, closedStatuses: [] });
    expect(rulesSummary(f)).toEqual({ field: "Không dùng field", closed: "Chỉ dùng trạng thái đóng của issue" });
  });
  it("có field và cột", () => {
    const f = { field: "Status", closed: ["Done", "Closed"] };
    expect(rulesPayload(f)).toEqual({ statusField: "Status", closedStatuses: ["Done", "Closed"] });
    expect(rulesSummary(f)).toEqual({ field: "Status", closed: "Done, Closed" });
  });
  it("có field nhưng không chọn cột → chỉ dùng trạng thái đóng của issue", () => {
    expect(rulesSummary({ field: "Status", closed: [] }).closed).toBe("Chỉ dùng trạng thái đóng của issue");
  });
});
