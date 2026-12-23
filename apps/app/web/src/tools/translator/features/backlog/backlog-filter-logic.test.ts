import { describe, expect, it } from "vitest";
import { assignedAttr, assigneesLabel, backlogUrlSearch, claimableNote, hasExtraFilter, toggleName } from "./backlog-filter-logic.ts";

const base = { state: "open" as const, q: "", statuses: [] as string[], unassigned: false, claimable: false };

describe("134 bộ lọc Backlog trên URL", () => {
  it("mặc định không ghi gì; giá trị khác mặc định thì ghi", () => {
    expect(backlogUrlSearch(base)).toEqual({});
    expect(backlogUrlSearch({ ...base, state: "closed", q: "#5", statuses: ["Todo", "Review"], unassigned: true, claimable: true })).toEqual({
      state: "closed",
      q: "#5",
      status: ["Todo", "Review"],
      assignee: "none",
      view: "claimable",
    });
  });

  it("toggleName giữ thứ tự chọn, không trùng", () => {
    expect(toggleName([], "Todo", true)).toEqual(["Todo"]);
    expect(toggleName(["Todo"], "Review", true)).toEqual(["Todo", "Review"]);
    expect(toggleName(["Todo", "Review"], "Todo", true)).toEqual(["Review", "Todo"]);
    expect(toggleName(["Todo", "Review"], "Todo", false)).toEqual(["Review"]);
  });

  it("AC-3 ghi chú Việc có thể nhận; có bộ lọc thêm", () => {
    expect(claimableNote(["Todo", "Review"])).toBe("Đang mở, chưa ai nhận, Status: Todo, Review.");
    expect(hasExtraFilter(base)).toBe(false);
    expect(hasExtraFilter({ ...base, statuses: ["Todo"] })).toBe(true);
    expect(hasExtraFilter({ ...base, unassigned: true })).toBe(true);
    expect(hasExtraFilter({ ...base, claimable: true })).toBe(true);
  });

  it("AC-5 ô người được assign", () => {
    expect(assigneesLabel(null)).toBeNull();
    expect(assigneesLabel([])).toBe("Chưa ai nhận");
    expect(assigneesLabel(["alice", "bob"])).toBe("@alice, @bob");
    expect(assignedAttr(null)).toBe("unknown");
    expect(assignedAttr([])).toBe("false");
    expect(assignedAttr(["a"])).toBe("true");
  });
});
