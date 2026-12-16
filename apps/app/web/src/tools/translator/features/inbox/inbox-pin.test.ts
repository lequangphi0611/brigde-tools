import { describe, expect, it } from "vitest";
import { pinButtonView, pinErrorText, pinFocusTarget } from "./inbox-pin.ts";

describe("111 AC-6 nút Ghim", () => {
  it("pinButtonView theo trạng thái server", () => {
    expect(pinButtonView(false)).toEqual({ pressed: false, tooltip: "Ghim lên đầu Inbox", next: true });
    expect(pinButtonView(true)).toEqual({ pressed: true, tooltip: "Bỏ ghim", next: false });
  });
  it("câu lỗi theo lần gửi", () => {
    expect(pinErrorText(true)).toBe("Không ghim được, hãy thử lại.");
    expect(pinErrorText(false)).toBe("Không bỏ ghim được, hãy thử lại.");
  });
});

describe("111 trả focus sau khi ghim / bỏ ghim (pinFocusTarget)", () => {
  const order = ["B", "A", "C", "D"];
  it("còn dòng → nút Ghim của nó (chỗ mới)", () => {
    expect(pinFocusTarget("C", order, new Set(["C", "B", "A", "D"]))).toEqual({ kind: "pin", issueId: "C" });
  });
  it("không còn → link dòng kế tiếp theo thứ tự cũ còn trong danh sách, không có thì dòng trước", () => {
    expect(pinFocusTarget("B", order, new Set(["A", "C", "D"]))).toEqual({ kind: "link", issueId: "A" });
    expect(pinFocusTarget("A", order, new Set(["B", "D"]))).toEqual({ kind: "link", issueId: "D" });
    expect(pinFocusTarget("D", order, new Set(["B", "A"]))).toEqual({ kind: "link", issueId: "A" });
  });
  it("không còn dòng nào → empty", () => {
    expect(pinFocusTarget("B", order, new Set())).toEqual({ kind: "empty" });
  });
});
