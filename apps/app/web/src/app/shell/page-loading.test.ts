import { describe, expect, it } from "vitest";
import { isGoingToAnotherPage } from "./page-loading.ts";

describe("đang sang trang khác (199 AC-3)", () => {
  it("đang chờ và địa chỉ trang khác → có", () => {
    expect(isGoingToAnotherPage("pending", "/worklog-assistant/calendar", "/todo")).toBe(true);
  });
  it("cùng trang (đổi search: bộ lọc, panel issue) → không", () => {
    expect(isGoingToAnotherPage("pending", "/backlog", "/backlog")).toBe(false);
  });
  it("đã tới nơi → không", () => {
    expect(isGoingToAnotherPage("idle", "/todo", "/backlog")).toBe(false);
  });
  it("lần tải đầu, chưa vào trang nào → không", () => {
    expect(isGoingToAnotherPage("pending", "/todo", undefined)).toBe(false);
  });
});
