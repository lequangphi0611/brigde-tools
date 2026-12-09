import { describe, expect, it } from "vitest";
import { menuKeyAction, menuOpenKeyAction } from "./menu-keys.ts";

describe("063 AC-2 phím của menu", () => {
  it("trong menu 4 mục", () => {
    expect(menuKeyAction("ArrowDown", 1, 4)).toEqual({ focus: 2 });
    expect(menuKeyAction("ArrowDown", 3, 4)).toEqual({ focus: 0 });
    expect(menuKeyAction("ArrowUp", 2, 4)).toEqual({ focus: 1 });
    expect(menuKeyAction("ArrowUp", 0, 4)).toEqual({ focus: 3 });
    expect(menuKeyAction("Home", 2, 4)).toEqual({ focus: 0 });
    expect(menuKeyAction("End", 1, 4)).toEqual({ focus: 3 });
    expect(menuKeyAction("Escape", 1, 4)).toBe("close");
    expect(menuKeyAction("Tab", 1, 4)).toBe("close-tab");
    expect(menuKeyAction("Enter", 1, 4)).toBe("select");
    expect(menuKeyAction(" ", 1, 4)).toBe("select");
    expect(menuKeyAction("a", 1, 4)).toBeNull();
  });

  it("trên nút ⋯", () => {
    for (const k of ["Enter", " ", "ArrowDown"]) expect(menuOpenKeyAction(k, 4)).toEqual({ focus: 0 });
    expect(menuOpenKeyAction("ArrowUp", 4)).toEqual({ focus: 3 });
    expect(menuOpenKeyAction("Escape", 4)).toBeNull();
  });
});
