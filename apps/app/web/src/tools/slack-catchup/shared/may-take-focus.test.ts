import { describe, expect, it } from "vitest";
import { mayTakeFocus } from "./may-take-focus.ts";

describe("mayTakeFocus", () => {
  const area = { contains: (node: string) => node === "trong thẻ" };

  it("chỉ lấy focus khi focus đang mất hoặc còn trong vùng vừa thao tác", () => {
    expect(mayTakeFocus(null, "body", area)).toBe(true);
    expect(mayTakeFocus("body", "body", null)).toBe(true);
    expect(mayTakeFocus("trong thẻ", "body", area)).toBe(true);
    expect(mayTakeFocus("ô token thẻ khác", "body", area)).toBe(false);
    expect(mayTakeFocus("ô token thẻ khác", "body", null)).toBe(false);
  });
});
