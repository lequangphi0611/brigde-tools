import { describe, expect, it } from "vitest";
import { backoffMs, pollIntervalMs } from "./schedule.ts";

describe("pollIntervalMs (D-8)", () => {
  it("60 000 ms khi open; 30 000 ms khi connecting, closed, unauthenticated", () => {
    expect(pollIntervalMs("open")).toBe(60_000);
    for (const s of ["connecting", "closed", "unauthenticated"] as const) expect(pollIntervalMs(s)).toBe(30_000);
  });
});

describe("backoffMs", () => {
  it("1, 2, 4, 8, 10, 10… giây khi không jitter (random = 0.5)", () => {
    expect([0, 1, 2, 3, 4, 5, 9].map((n) => backoffMs(n, () => 0.5))).toEqual([1000, 2000, 4000, 8000, 10_000, 10_000, 10_000]);
  });

  it("jitter ±20%", () => {
    expect(backoffMs(0, () => 0)).toBe(800);
    expect(backoffMs(0, () => 0.999999)).toBe(1200);
    expect(backoffMs(4, () => 0)).toBe(8000);
    expect(backoffMs(4, () => 0.999999)).toBe(12_000);
  });
});
