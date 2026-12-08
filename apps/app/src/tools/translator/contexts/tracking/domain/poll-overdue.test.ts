import { describe, expect, it } from "vitest";
import { pollOverdue } from "./poll-overdue.ts";

const T0 = "2026-12-01T03:00:00.000Z";
const plus = (ms: number) => new Date(Date.parse(T0) + ms).toISOString();

describe("pollOverdue (AC-16)", () => {
  it("chưa poll lần nào → false", () => {
    expect(pollOverdue(null, 5, T0)).toBe(false);
  });
  it("đúng bằng 3 × interval → chưa trễ; hơn 1 ms → trễ", () => {
    expect(pollOverdue(T0, 5, plus(15 * 60_000))).toBe(false);
    expect(pollOverdue(T0, 5, plus(15 * 60_000 + 1))).toBe(true);
  });
  it("interval 1 và 60 đúng công thức", () => {
    expect(pollOverdue(T0, 1, plus(3 * 60_000))).toBe(false);
    expect(pollOverdue(T0, 1, plus(3 * 60_000 + 1))).toBe(true);
    expect(pollOverdue(T0, 60, plus(180 * 60_000))).toBe(false);
    expect(pollOverdue(T0, 60, plus(180 * 60_000 + 1))).toBe(true);
  });
});
