import { describe, expect, it } from "vitest";
import { headerState, rowName, selectedOf, toggled } from "./selection.ts";

const list = [{ id: "1" }, { id: "2" }, { id: "3" }];

describe("chọn dòng (204)", () => {
  it("theo thứ tự bảng, bỏ id không còn", () => {
    expect(selectedOf(list, new Set(["3", "1", "9"]))).toEqual([{ id: "1" }, { id: "3" }]);
  });

  it("chọn tất cả ba trạng thái", () => {
    expect(headerState(0, 3)).toEqual({ checked: false, indeterminate: false });
    expect(headerState(1, 3)).toEqual({ checked: false, indeterminate: true });
    expect(headerState(3, 3)).toEqual({ checked: true, indeterminate: false });
  });

  it("tick, bỏ tick", () => {
    expect([...toggled(toggled(new Set(), "1", true), "1", false)]).toEqual([]);
  });

  it("tên checkbox", () => {
    expect(rowName({ issueKey: "SM-1", issueSummary: "tiêu đề", description: "Sửa\n  form" })).toBe("Chọn SM-1, Sửa form");
    expect(rowName({ issueKey: "SM-1", issueSummary: "tiêu đề" })).toBe("Chọn SM-1, tiêu đề");
    expect(rowName({ issueKey: "SM-1", issueSummary: null })).toBe("Chọn SM-1");
  });
});
