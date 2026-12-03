import { describe, expect, it } from "vitest";
import { searchNoResultsCopy, stateNoResultsCopy } from "./no-results-copy.ts";

describe("searchNoResultsCopy", () => {
  it("Mở: gợi ý issue đã đóng khớp", () => {
    const c = searchNoResultsCopy("閉じた", "open", { open: 0, closed: 1 });
    expect(c).toEqual({ title: "Không có issue khớp “閉じた”.", detail: "Có 1 issue đã đóng khớp từ khoá.", showAll: true });
  });
  it("Đóng: gợi ý issue đang mở khớp", () => {
    expect(searchNoResultsCopy("x", "closed", { open: 3, closed: 0 })).toMatchObject({ detail: "Có 3 issue đang mở khớp từ khoá.", showAll: true });
  });
  it("không có gì ở trạng thái kia, hoặc Tất cả: gợi ý cách tìm", () => {
    expect(searchNoResultsCopy("x", "open", { open: 0, closed: 0 })).toMatchObject({ showAll: false, detail: expect.stringContaining("#123") });
    expect(searchNoResultsCopy("x", "all", { open: 0, closed: 0 }).showAll).toBe(false);
  });
});

describe("stateNoResultsCopy", () => {
  it("copy theo trạng thái", () => {
    expect(stateNoResultsCopy("open").title).toBe("Không có issue đang mở.");
    expect(stateNoResultsCopy("closed").title).toBe("Không có issue đã đóng.");
    expect(stateNoResultsCopy("open").showAll).toBe(true);
  });
});
