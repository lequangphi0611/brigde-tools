import { describe, expect, it } from "vitest";
import { placeName } from "./errors-logic.ts";
import { toolName } from "./tool-name.ts";

describe("tên tool của trang Lỗi (225)", () => {
  it("lấy từ registry; lỗi không thuộc tool nào là Toàn app; id lạ giữ nguyên", () => {
    expect([toolName("todo"), toolName("app"), toolName("la")]).toEqual(["Todo", "Toàn app", "la"]);
  });
  it("trong câu 'ở …' thì Toàn app thành Bridge Tools", () => {
    expect([placeName("app", toolName), placeName("todo", toolName)]).toEqual(["Bridge Tools", "Todo"]);
  });
});
