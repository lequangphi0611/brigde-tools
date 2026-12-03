import { describe, expect, it } from "vitest";
import { panelKeyAction, type PanelKeyEventLike } from "./panel-keys.ts";

const ev = (over: Partial<PanelKeyEventLike> & { key: string }): PanelKeyEventLike => ({ ctrlKey: false, altKey: false, metaKey: false, ...over });

describe("panelKeyAction", () => {
  it("j xuống, k lên (không phân biệt hoa thường)", () => {
    expect(panelKeyAction(ev({ key: "j" }))).toBe("next");
    expect(panelKeyAction(ev({ key: "k" }))).toBe("prev");
    expect(panelKeyAction(ev({ key: "J" }))).toBe("next");
  });
  it("phím khác → null", () => {
    expect(panelKeyAction(ev({ key: "Escape" }))).toBeNull();
    expect(panelKeyAction(ev({ key: "x" }))).toBeNull();
  });
  it("có Ctrl/Alt/Meta → null", () => {
    expect(panelKeyAction(ev({ key: "j", ctrlKey: true }))).toBeNull();
    expect(panelKeyAction(ev({ key: "j", altKey: true }))).toBeNull();
    expect(panelKeyAction(ev({ key: "k", metaKey: true }))).toBeNull();
  });
  it("đang gõ IME → null", () => {
    expect(panelKeyAction(ev({ key: "j", isComposing: true }))).toBeNull();
  });
  it("focus trong ô nhập → null", () => {
    for (const tagName of ["INPUT", "textarea", "SELECT"]) expect(panelKeyAction(ev({ key: "j", target: { tagName } }))).toBeNull();
    expect(panelKeyAction(ev({ key: "j", target: { tagName: "DIV", isContentEditable: true } }))).toBeNull();
    expect(panelKeyAction(ev({ key: "j", target: { tagName: "BUTTON" } }))).toBe("next");
  });
  it("phím giữ lặp vẫn chuyển", () => {
    expect(panelKeyAction(ev({ key: "j", repeat: true }))).toBe("next");
  });
});
