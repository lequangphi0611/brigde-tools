import { describe, expect, it } from "vitest";
import { isClientKey } from "./client-key.ts";

describe("145 khoá phía client", () => {
  it("đúng 32 ký tự hex thường", () => {
    expect(isClientKey("0123456789abcdef0123456789abcdef")).toBe(true);
    for (const bad of ["", "abc", "A".repeat(32), "g".repeat(32), "a".repeat(31), "a".repeat(33), ` ${"a".repeat(32)}`]) {
      expect([bad, isClientKey(bad)]).toEqual([bad, false]);
    }
  });
});
