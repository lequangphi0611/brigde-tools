import { describe, expect, it } from "vitest";
import {
  assignedAttr,
  assigneesLabel,
  backlogUrlSearch,
  canSaveFilter,
  claimableNote,
  hasExtraFilter,
  hasFilterInSearch,
  withoutExtraFilters,
  isDefaultSavedFilter,
  savedFilterOf,
  savedFilterSearch,
  toggleName,
  usingSavedFilter,
} from "./backlog-filter-logic.ts";

const base = { state: "open" as const, q: "", statuses: [] as string[], labels: [] as string[], unassigned: false, claimable: false };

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

describe("135 lọc label và bộ lọc đã lưu", () => {
  const saved = { state: "open" as const, statuses: [], labels: ["backend"], unassigned: true, claimable: false };

  it("AC-1 label lên URL theo thứ tự chọn; có label là có bộ lọc thêm", () => {
    expect(backlogUrlSearch({ ...base, labels: ["bug", "frontend"] })).toEqual({ label: ["bug", "frontend"] });
    expect(hasExtraFilter({ ...base, labels: ["bug"] })).toBe(true);
  });

  it("AC-2 bộ lọc lưu được không gồm từ khoá; mặc định; nút Lưu bật khi khác mặc định và khác bản đã lưu", () => {
    expect(savedFilterOf({ ...base, q: "#5", labels: ["backend"], unassigned: true })).toEqual(saved);
    expect(isDefaultSavedFilter(savedFilterOf(base))).toBe(true);
    expect(canSaveFilter(base, null)).toBe(false);
    expect(canSaveFilter({ ...base, q: "abc" }, null)).toBe(false);
    expect(canSaveFilter({ ...base, labels: ["backend"], unassigned: true }, null)).toBe(true);
    expect(canSaveFilter({ ...base, labels: ["backend"], unassigned: true, q: "x" }, saved)).toBe(false);
    expect(canSaveFilter({ ...base, unassigned: true }, saved)).toBe(true);
    expect(canSaveFilter(base, saved)).toBe(false);
    expect(usingSavedFilter({ ...base, labels: ["backend"], unassigned: true }, saved)).toBe(true);
    expect(usingSavedFilter({ ...base, unassigned: true }, saved)).toBe(false);
    expect(usingSavedFilter(base, null)).toBe(false);
  });

  it("AC-2 URL đã mang bộ lọc thì không áp bản đã lưu; search của bản đã lưu không có từ khoá", () => {
    expect(hasFilterInSearch({})).toBe(false);
    expect(hasFilterInSearch({ state: "all" })).toBe(true);
    expect(hasFilterInSearch({ label: ["bug"] })).toBe(true);
    expect(hasFilterInSearch({ status: ["Todo"] })).toBe(true);
    expect(hasFilterInSearch({ assignee: "none" })).toBe(true);
    expect(hasFilterInSearch({ view: "claimable" })).toBe(true);
    expect(savedFilterSearch(saved)).toEqual({ label: ["backend"], assignee: "none" });
    expect(savedFilterSearch({ ...saved, labels: [], unassigned: false, state: "closed", claimable: true })).toEqual({ state: "closed", view: "claimable" });
  });
});

describe("190 A5 bỏ các bộ lọc thêm khi không tìm thấy", () => {
  it("giữ từ khoá và trạng thái, bỏ Status, label, người nhận, Việc có thể nhận", () => {
    const next = withoutExtraFilters({ state: "all", q: "104", statuses: ["Doing"], labels: ["bug"], unassigned: true, claimable: true });
    expect(next).toEqual({ state: "all", q: "104", statuses: [], labels: [], unassigned: false, claimable: false });
    expect(hasExtraFilter(next)).toBe(false);
  });
});
