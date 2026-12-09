import { describe, expect, it } from "vitest";
import { RequestRateMeter, shouldCountRequest } from "./request-rate-meter.ts";

describe("RequestRateMeter (AC-16)", () => {
  it("120 request trong 60 giây gần nhất và 30 request cũ hơn → 2 request/giây", () => {
    let now = 1_000_000;
    const meter = new RequestRateMeter(() => now);
    for (let i = 0; i < 30; i++) meter.record();
    now += 61_000;
    for (let i = 0; i < 120; i++) {
      meter.record();
      now += 400; // 120 * 0.4 s = 48 s
    }
    expect(meter.requestsPerSecond()).toBe(2);
  });

  it("request đúng mốc 60 giây trước đã rơi khỏi cửa sổ; không request → 0", () => {
    let now = 0;
    const meter = new RequestRateMeter(() => now);
    expect(meter.requestsPerSecond()).toBe(0);
    meter.record();
    now = 59_999;
    expect(meter.requestsPerSecond()).toBeCloseTo(1 / 60);
    now = 60_000;
    expect(meter.requestsPerSecond()).toBe(0);
  });

  it("chỉ đếm /api/*, trừ /api/events, /__test__/*, file tĩnh", () => {
    expect(shouldCountRequest("/api/issues")).toBe(true);
    expect(shouldCountRequest("/api/status/summary")).toBe(true);
    expect(shouldCountRequest("/api/events")).toBe(false);
    expect(shouldCountRequest("/__test__/clock")).toBe(false);
    expect(shouldCountRequest("/assets/index.js")).toBe(false);
    expect(shouldCountRequest("/")).toBe(false);
    expect(shouldCountRequest("/api")).toBe(false);
  });
});
