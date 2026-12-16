import { describe, expect, it } from "vitest";
import { panelEscapeAction, panelKeyAction, type PanelKeyEventLike } from "./panel-keys.ts";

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

describe("panelEscapeAction (112 AC-15)", () => {
  it("Escape đóng khi focus ở body, link, nút, phần tử trong panel", () => {
    expect(panelEscapeAction(ev({ key: "Escape" }))).toBe("close");
    for (const tagName of ["BODY", "A", "BUTTON", "DIV", "SECTION"]) expect(panelEscapeAction(ev({ key: "Escape", target: { tagName } }))).toBe("close");
    expect(panelEscapeAction(ev({ key: "Escape", shiftKey: true, target: { tagName: "A" } }))).toBe("close");
  });
  it("focus trong ô nhập → null (ô nhập tự xử lý Esc)", () => {
    for (const tagName of ["INPUT", "textarea", "SELECT"]) expect(panelEscapeAction(ev({ key: "Escape", target: { tagName } }))).toBeNull();
    expect(panelEscapeAction(ev({ key: "Escape", target: { tagName: "DIV", isContentEditable: true } }))).toBeNull();
  });
  it("IME, giữ lặp, Ctrl/Alt/Meta, đã xử lý → null", () => {
    expect(panelEscapeAction(ev({ key: "Escape", isComposing: true }))).toBeNull();
    expect(panelEscapeAction(ev({ key: "Escape", repeat: true }))).toBeNull();
    expect(panelEscapeAction(ev({ key: "Escape", ctrlKey: true }))).toBeNull();
    expect(panelEscapeAction(ev({ key: "Escape", altKey: true }))).toBeNull();
    expect(panelEscapeAction(ev({ key: "Escape", metaKey: true }))).toBeNull();
    expect(panelEscapeAction(ev({ key: "Escape", defaultPrevented: true }))).toBeNull();
  });
  it("phím khác Escape → null", () => {
    for (const key of ["Esc", "j", "Enter", "Tab"]) expect(panelEscapeAction(ev({ key }))).toBeNull();
  });
});
