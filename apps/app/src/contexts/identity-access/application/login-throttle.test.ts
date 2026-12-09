import { describe, expect, it } from "vitest";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { LoginThrottle, SignupThrottle } from "./login-throttle.ts";

describe("059 AC-2 SignupThrottle (10 lần / 15 phút / địa chỉ)", () => {
  it("lần 11 bị chặn với retryAfterSec 900; địa chỉ khác qua; sau 15 phút qua lại", () => {
    const clock = new ControllableClock();
    const t = new SignupThrottle(clock);
    for (let i = 0; i < 10; i++) expect(t.reserve("10.0.0.5")).toEqual({ blocked: false });
    expect(t.reserve("10.0.0.5")).toEqual({ blocked: true, retryAfterSec: 900 });
    expect(t.reserve("10.0.0.6")).toEqual({ blocked: false });
    clock.set(new Date(clock.now().getTime() + 15 * 60 * 1000).toISOString());
    expect(t.reserve("10.0.0.5")).toEqual({ blocked: false });
  });
  it("reset xoá đếm", () => {
    const t = new SignupThrottle(new ControllableClock());
    for (let i = 0; i < 11; i++) t.reserve("a");
    t.reset();
    expect(t.reserve("a")).toEqual({ blocked: false });
  });
  it("LoginThrottle vẫn chặn ở lần sai thứ 6", () => {
    const t = new LoginThrottle(new ControllableClock());
    for (let i = 0; i < 5; i++) expect(t.reserve("k").blocked).toBe(false);
    expect(t.reserve("k")).toEqual({ blocked: true, retryAfterSec: 900 });
  });
});
