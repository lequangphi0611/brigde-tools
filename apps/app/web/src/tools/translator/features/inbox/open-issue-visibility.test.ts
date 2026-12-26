import { describe, expect, it } from "vitest";
import { canOpenByLink } from "./open-issue-visibility.ts";

describe("117 AC-13 canOpenByLink", () => {
  it("admin luôn hiện; member chỉ khi đã biết có board", () => {
    expect(canOpenByLink({ isAdmin: true, noBoard: false })).toBe(true);
    expect(canOpenByLink({ isAdmin: true, noBoard: true })).toBe(true);
    expect(canOpenByLink({ isAdmin: false, noBoard: false })).toBe(true);
    expect(canOpenByLink({ isAdmin: false, noBoard: true })).toBe(false);
  });
});
