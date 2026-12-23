import { describe, expect, it } from "vitest";
import { isDefaultBacklogFilter, normalizeSavedBacklogFilter, type SavedBacklogFilter } from "./saved-backlog-filter.ts";

const F = (over: Partial<SavedBacklogFilter> = {}): SavedBacklogFilter => ({ state: "open", statuses: [], labels: [], unassigned: false, claimable: false, ...over });

describe("135 AC-7 normalizeSavedBacklogFilter", () => {
  it("cắt khoảng trắng, bỏ rỗng, bỏ trùng (so đúng chữ), giữ thứ tự; giữ state và cờ", () => {
    expect(normalizeSavedBacklogFilter(F({ state: "all", statuses: [" Todo ", "Todo", "", "Review"], labels: [" bug", "bug ", "UI", "ui", "  "], unassigned: true }))).toEqual(
      F({ state: "all", statuses: ["Todo", "Review"], labels: ["bug", "UI", "ui"], unassigned: true }),
    );
    expect(normalizeSavedBacklogFilter(F({ claimable: true }))).toEqual(F({ claimable: true }));
    expect(normalizeSavedBacklogFilter(F({ state: "closed" }))).toEqual(F({ state: "closed" }));
  });

  it("bộ lọc mặc định (kể cả chỉ có tên rỗng) và null → null", () => {
    expect(normalizeSavedBacklogFilter(null)).toBeNull();
    expect(normalizeSavedBacklogFilter(F())).toBeNull();
    expect(normalizeSavedBacklogFilter(F({ statuses: [" "], labels: [""] }))).toBeNull();
  });

  it("isDefaultBacklogFilter", () => {
    expect(isDefaultBacklogFilter(F())).toBe(true);
    expect(isDefaultBacklogFilter(F({ labels: ["bug"] }))).toBe(false);
    expect(isDefaultBacklogFilter(F({ unassigned: true }))).toBe(false);
    expect(isDefaultBacklogFilter(F({ state: "all" }))).toBe(false);
  });
});
