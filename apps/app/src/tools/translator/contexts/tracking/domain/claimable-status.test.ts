import { describe, expect, it } from "vitest";
import { normalizeClaimableStatuses } from "./claimable-status.ts";

describe("134 AC-6 normalizeClaimableStatuses", () => {
  it("cắt khoảng trắng, bỏ rỗng, bỏ trùng, giữ thứ tự", () => {
    expect(normalizeClaimableStatuses([" Doing ", "Doing", "", "  ", "Todo", "todo"])).toEqual(["Doing", "Todo", "todo"]);
    expect(normalizeClaimableStatuses([])).toEqual([]);
  });
});
