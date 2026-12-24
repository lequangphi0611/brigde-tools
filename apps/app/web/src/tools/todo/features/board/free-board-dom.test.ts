import { afterEach, describe, expect, it, vi } from "vitest";
import { measureSpots, visibleCorner } from "./free-board-dom.ts";

const box = (left: number, top: number) => () => ({ left, top });

describe("đo chỗ trên bảng (159)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("chỗ đo được nằm trong 0–20000", () => {
    const card = (id: number, left: number, top: number) => ({ dataset: { stickyId: String(id) }, getBoundingClientRect: box(left, top) });
    const board = { getBoundingClientRect: box(10, 10), querySelectorAll: () => [card(1, 5, 5), card(2, 40_000, 25_000)] };
    expect(measureSpots(board as unknown as HTMLElement)).toEqual([
      { stickyId: 1, x: 0, y: 0 },
      { stickyId: 2, x: 20_000, y: 20_000 },
    ]);
  });

  it("góc đang thấy cũng vậy", () => {
    vi.stubGlobal("getComputedStyle", () => ({ paddingLeft: "0px" }));
    const board = { getBoundingClientRect: box(-30_000, -30_000), parentElement: { getBoundingClientRect: box(0, 0) } };
    expect(visibleCorner(board as unknown as HTMLElement)).toEqual({ x: 20_000, y: 20_000 });
  });
});
