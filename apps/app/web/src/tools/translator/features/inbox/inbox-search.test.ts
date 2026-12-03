import { describe, expect, it } from "vitest";
import { filtersFromSearch, listKind, projectLabel, searchFromFilters, truncatedLine } from "./inbox-search.ts";

describe("filtersFromSearch / searchFromFilters", () => {
  it("URL trống → mặc định, và ngược lại không ghi gì lên URL", () => {
    const f = filtersFromSearch({});
    expect(f).toEqual({ state: "open", project: undefined, q: "" });
    expect(searchFromFilters(f)).toEqual({});
  });
  it("chỉ ghi giá trị khác mặc định", () => {
    expect(searchFromFilters({ state: "all", project: 2, q: " #12 " })).toEqual({ state: "all", project: 2, q: "#12" });
    expect(searchFromFilters({ state: "open", project: undefined, q: "   " })).toEqual({});
    expect(searchFromFilters({ state: "closed", project: undefined, q: "" })).toEqual({ state: "closed" });
  });
  it("đọc lại đủ bộ lọc", () => {
    expect(filtersFromSearch({ state: "closed", project: 3, q: "ログイン" })).toEqual({ state: "closed", project: 3, q: "ログイン" });
  });
});

describe("listKind", () => {
  const rows = [{}];
  it("có dòng → list", () => expect(listKind({ issues: rows, counts: { open: 1, closed: 0 } }, "")).toBe("list"));
  it("phạm vi không có issue nào, không tìm → empty", () => expect(listKind({ issues: [], counts: { open: 0, closed: 0 } }, "")).toBe("empty"));
  it("mọi issue đều đóng (mặc định Mở) → no-results", () => expect(listKind({ issues: [], counts: { open: 0, closed: 2 } }, "")).toBe("no-results"));
  it("có từ khoá mà rỗng → no-results kể cả phạm vi rỗng", () => expect(listKind({ issues: [], counts: { open: 0, closed: 0 } }, "x")).toBe("no-results"));
});

describe("nhãn", () => {
  it("truncatedLine", () => expect(truncatedLine(100, 150)).toBe("Đang hiện 100 / 150 issue. Dùng ô tìm để thu hẹp."));
  it("projectLabel: tên hoặc owner/số", () => {
    expect(projectLabel({ title: "Fake Project", owner: "fake", number: 1 })).toBe("Fake Project");
    expect(projectLabel({ title: null, owner: "fake", number: 2 })).toBe("fake/2");
  });
});
