import { describe, expect, it } from "vitest";
import { restoredElement } from "./focus.ts";

const element = (name: string, found: Record<string, unknown> = {}) => ({ name, querySelector: (selector: string) => found[selector] ?? null });
const page = (found: Record<string, unknown>) => element("page", found) as unknown as ParentNode;

describe("chỗ focus của thứ vừa lấy lại (146 AC-25, 158 AC-10)", () => {
  const card = '[data-sticky-id="3"]';
  const show = '[data-testid="todo-child-show"]';
  const add = '[data-testid="todo-quick-add"]';

  it("có thẻ: nút ⋯ của nó, không thấy thì ô ghi nhanh", () => {
    const more = element("more");
    const input = element("input");
    expect(restoredElement(page({ [card]: element("card", { ".more": more, [add]: input }), [show]: element("show") }), 3, ".more")).toBe(more);
    expect(restoredElement(page({ [card]: element("card", { [add]: input }) }), 3, ".more")).toBe(input);
  });

  it("nằm ở chỗ ẩn: nút Hiện lại nếu khay đang có", () => {
    const button = element("show");
    expect(restoredElement(page({ [show]: button }), 3, ".more")).toBe(button);
    expect(restoredElement(page({}), 3, ".more")).toBeNull();
  });
});
