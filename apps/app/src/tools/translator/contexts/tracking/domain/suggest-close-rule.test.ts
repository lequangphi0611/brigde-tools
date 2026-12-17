import { describe, expect, it } from "vitest";
import { closeRuleChoice, suggestCloseRule, toCloseRule } from "./suggest-close-rule.ts";

describe("suggestCloseRule (013b AC-2)", () => {
  it("field Status đầu tiên + option Done/Closed", () => {
    expect(
      suggestCloseRule([
        { name: "優先度", options: ["高", "低"] },
        { name: "Status", options: ["Todo", "In Progress", "Done", "Closed"] },
      ]),
    ).toEqual({ statusField: "Status", closedStatuses: ["Done", "Closed"] });
  });

  it("tên tiếng Nhật", () => {
    expect(suggestCloseRule([{ name: "ステータス", options: ["未着手", "対応中", "完了"] }])).toEqual({ statusField: "ステータス", closedStatuses: ["完了"] });
  });

  it("chữ toàn khổ và khoảng trắng: khớp nhưng giữ tên gốc", () => {
    expect(suggestCloseRule([{ name: "ｓｔａｔｕｓ ", options: ["ＤＯＮＥ"] }])).toEqual({ statusField: "ｓｔａｔｕｓ ", closedStatuses: ["ＤＯＮＥ"] });
  });

  it("không option khớp -> field vẫn gợi ý, closedStatuses rỗng", () => {
    expect(suggestCloseRule([{ name: "Status", options: ["Todo", "Doing"] }])).toEqual({ statusField: "Status", closedStatuses: [] });
  });

  it("không có field Status -> null", () => {
    expect(suggestCloseRule([])).toEqual({ statusField: null, closedStatuses: [] });
    expect(suggestCloseRule([{ name: "優先度", options: ["高"] }])).toEqual({ statusField: null, closedStatuses: [] });
  });
});

describe("toCloseRule", () => {
  it("null -> Status + rỗng; khử trùng theo tên chuẩn hoá, giữ lần đầu", () => {
    expect(toCloseRule(null, [])).toEqual({ statusField: "Status", closedStatuses: [] });
    expect(toCloseRule("Status", ["Done", "done ", "Closed"])).toEqual({ statusField: "Status", closedStatuses: ["Done", "Closed"] });
  });
});

describe("closeRuleChoice (120b D-2)", () => {
  it("closedStatuses rỗng -> statusField null (dạng \"không dùng field\" của wizard); còn lại giữ nguyên", () => {
    expect(closeRuleChoice({ statusField: "Status", closedStatuses: [] })).toEqual({ statusField: null, closedStatuses: [] });
    expect(closeRuleChoice({ statusField: "ステータス", closedStatuses: [] })).toEqual({ statusField: null, closedStatuses: [] });
    expect(closeRuleChoice({ statusField: "Status", closedStatuses: ["Done", "完了"] })).toEqual({ statusField: "Status", closedStatuses: ["Done", "完了"] });
  });
  it("ngược của toCloseRule", () => {
    expect(toCloseRule(closeRuleChoice({ statusField: "Status", closedStatuses: [] }).statusField, [])).toEqual({ statusField: "Status", closedStatuses: [] });
  });
});
