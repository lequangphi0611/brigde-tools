import { describe, expect, it } from "vitest";
import { DEFAULT_USAGE_THRESHOLDS as T, parseUsageThresholds, toolUseState, usageGroup, type ToolUseState } from "./usage-status.ts";

const state = (lastUsedDaysAgo: number | null, grantedDaysAgo: number | null, countedDaysAgo: number | null = 60, t = T): ToolUseState => toolUseState({ lastUsedDaysAgo, grantedDaysAgo, countedDaysAgo }, t);

describe("toolUseState (224)", () => {
  it("AC-1 mốc 30 ngày: 29 còn đang dùng, 30 là lâu không dùng", () => {
    expect([state(0, 50), state(29, 50), state(30, 50), state(59, 50)]).toEqual(["active", "active", "idle", "idle"]);
  });

  it("AC-2 mốc 7 ngày: cấp 7 ngày trước còn mới, 8 ngày trước là chưa bắt đầu", () => {
    expect([state(null, 0), state(null, 7), state(null, 8), state(null, 59)]).toEqual(["new", "new", "not_started", "not_started"]);
  });

  it("AC-3 được cấp từ ngày bắt đầu đếm trở về trước: chưa đủ 30 ngày đếm thì không kết luận, không bao giờ nói là chưa bắt đầu", () => {
    expect([state(null, 100, 10), state(null, 100, 29), state(null, 100, 30)]).toEqual(["unknown", "unknown", "idle"]);
    expect([state(null, 20, 20), state(null, 40, 40)]).toEqual(["unknown", "idle"]);
    expect([state(null, 100, null), state(null, 8, null), state(null, 3, null)]).toEqual(["unknown", "unknown", "new"]);
  });

  it("AC-5 cấp lại 3 ngày trước, lần dùng cũ đã lâu → mới được cấp; quá 7 ngày vẫn chưa dùng lại → lâu không dùng", () => {
    expect([state(50, 3), state(50, 8)]).toEqual(["new", "idle"]);
  });

  it("AC-5 đã dùng sau khi được cấp thì không còn là mới được cấp, dù mốc chưa bắt đầu dài hơn mốc lâu không dùng", () => {
    const wide = { startDays: 90, idleDays: 7 };
    expect([state(20, 60, 200, wide), state(60, 60, 200, wide), state(61, 60, 200, wide)]).toEqual(["idle", "idle", "new"]);
  });

  it("AC-6 admin: chưa dùng là unused, dùng lâu rồi là idle", () => {
    expect([state(null, null), state(null, null, null), state(3, null), state(30, null)]).toEqual(["unused", "unused", "active", "idle"]);
  });
});

describe("usageGroup (224)", () => {
  const group = (states: ToolUseState[], last: number | null) => usageGroup(states, last, T);

  it("AC-1, AC-4 dùng bất kỳ tool nào gần đây là đang dùng", () => {
    expect([group(["idle", "active", "not_started"], 0), group(["not_started"], 1)]).toEqual(["active", "active"]);
  });

  it("AC-2 chưa bắt đầu khi chắc chắn chưa dùng tool nào", () => {
    expect([group(["not_started"], null), group(["not_started", "new"], null), group(["new", "new"], null)]).toEqual(["not_started", "not_started", "undecided"]);
    expect(group(["not_started", "unknown"], null)).toBe("undecided");
  });

  it("AC-1, AC-5 lâu không dùng: từng dùng, kể cả tool đã thu hồi; mọi tool mới được cấp thì chưa kết luận", () => {
    expect([group(["idle"], 40), group(["idle", "new"], 40), group(["not_started"], 100), group(["idle", "not_started"], null)]).toEqual(["idle", "idle", "idle", "idle"]);
    expect(group(["new"], 100)).toBe("undecided");
  });

  it("AC-6 admin chưa dùng gì, hoặc người không được cấp tool nào → chưa xếp", () => {
    expect([group(["unused", "unused"], null), group([], 0), group([], null)]).toEqual(["undecided", "undecided", "undecided"]);
  });
});

describe("parseUsageThresholds (224)", () => {
  it("AC-9 nhận đủ hai số nguyên trong khoảng, gồm hai đầu", () => {
    for (const t of [{ startDays: 1, idleDays: 7 }, { startDays: 90, idleDays: 180 }]) expect(parseUsageThresholds(t)).toEqual(t);
  });

  it("AC-9 ngoài khoảng, không nguyên, thiếu, thừa, sai kiểu → null", () => {
    const bad = [{ startDays: 0, idleDays: 30 }, { startDays: 91, idleDays: 30 }, { startDays: 7, idleDays: 6 }, { startDays: 7, idleDays: 181 }, { startDays: 7.5, idleDays: 30 }, { startDays: "7", idleDays: 30 }, { startDays: 7 }, { startDays: 7, idleDays: 30, x: 1 }, null, 7, [7, 30], undefined];
    expect(bad.map(parseUsageThresholds)).toEqual(bad.map(() => null));
  });
});
