import { describe, expect, it } from "vitest";
import { MAX_TODAY_ITEMS, todayLimitReached } from "./today-item.ts";

describe("147 TodayItem", () => {
  it("AC-14: tối đa 20 mục", () => {
    expect(MAX_TODAY_ITEMS).toBe(20);
    expect(todayLimitReached(19)).toBe(false);
    expect(todayLimitReached(20)).toBe(true);
  });

});
