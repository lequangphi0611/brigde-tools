import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { animateHeight } from "./row-motion.ts";

function fakeElement(height: number) {
  const classes = new Set<string>();
  const style = { height: "" };
  return {
    style,
    classes,
    offsetHeight: height,
    classList: { add: (c: string) => void classes.add(c), remove: (c: string) => void classes.delete(c) },
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}

describe("animateHeight", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("đổi dạng lần nữa trước khi xong: hẹn giờ lần trước không xoá chuyển động của lần sau", () => {
    const el = fakeElement(170);
    const first = vi.fn();
    const second = vi.fn();
    animateHeight(el as unknown as HTMLElement, 73, "moving", first);
    vi.advanceTimersByTime(100);
    el.offsetHeight = 73;
    animateHeight(el as unknown as HTMLElement, 170, "moving", second);
    vi.advanceTimersByTime(150);
    expect([el.style.height, [...el.classes]]).toEqual(["73px", ["moving"]]);
    expect(first).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect([el.style.height, [...el.classes], second.mock.calls.length]).toEqual(["", [], 1]);
  });
});
