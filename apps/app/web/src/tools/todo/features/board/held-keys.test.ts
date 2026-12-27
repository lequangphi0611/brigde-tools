import { describe, expect, it } from "vitest";
import { heldKeys } from "./held-keys.ts";

describe("heldKeys", () => {
  it("lệnh xong trước không gỡ khoá của lệnh còn chạy trên cùng dòng", () => {
    const keys = heldKeys();
    const first = keys.hold("a");
    const second = keys.hold("a");
    second();
    expect(keys.has("a")).toBe(true);
    first();
    expect(keys.has("a")).toBe(false);
  });

  it("các khoá độc lập", () => {
    const keys = heldKeys();
    keys.hold("a");
    keys.hold("b")();
    expect(keys.has("a")).toBe(true);
    expect(keys.has("b")).toBe(false);
  });
});
