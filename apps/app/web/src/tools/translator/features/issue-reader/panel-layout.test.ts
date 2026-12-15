import { describe, expect, it } from "vitest";
import { listInert, PANEL_SIDE_MIN, PANEL_SIDE_QUERY, panelLayoutMode } from "./panel-layout.ts";

describe("panelLayoutMode (112 AC-17)", () => {
  it("ngưỡng B = 1200px: ≥ B là side, < B là cover", () => {
    expect(PANEL_SIDE_MIN).toBe(1200);
    expect(panelLayoutMode(1200)).toBe("side");
    expect(panelLayoutMode(1199)).toBe("cover");
    expect(panelLayoutMode(1920)).toBe("side");
  });
  it("1280 luôn là side; 1024, 900, 720 là cover", () => {
    expect(panelLayoutMode(1280)).toBe("side");
    for (const w of [1024, 900, 720, 390]) expect(panelLayoutMode(w)).toBe("cover");
  });
  it("media query cùng số", () => {
    expect(PANEL_SIDE_QUERY).toBe("(min-width: 1200px)");
  });
});

describe("listInert (112 AC-17)", () => {
  it("cover: vùng danh sách inert; side: không", () => {
    expect(listInert("cover")).toBe(true);
    expect(listInert("side")).toBe(false);
  });
});
