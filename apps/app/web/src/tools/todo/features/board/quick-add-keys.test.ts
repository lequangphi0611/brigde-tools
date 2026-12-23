import { describe, expect, it } from "vitest";
import { newClientKey } from "./client-key.ts";
import { enterAction, isCancelKey } from "./quick-add-keys.ts";

const press = (over: Partial<Parameters<typeof enterAction>[0]> = {}) => ({ key: "Enter", isComposing: false, keyCode: 13, repeat: false, ...over });

describe("enterAction (145 AC-7)", () => {
  it("Enter thường thì gửi", () => {
    expect(enterAction(press())).toBe("submit");
  });

  it("Enter lúc bộ gõ đang ghép chữ (isComposing hoặc keyCode 229) không gửi", () => {
    expect(enterAction(press({ isComposing: true }))).toBe("block");
    expect(enterAction(press({ keyCode: 229 }))).toBe("block");
  });

  it("giữ phím Enter không gửi lặp", () => {
    expect(enterAction(press({ repeat: true }))).toBe("block");
  });

  it("phím khác bỏ qua", () => {
    expect(enterAction(press({ key: "a", keyCode: 65 }))).toBe("ignore");
  });
});

describe("isCancelKey (146 AC-2, AC-4)", () => {
  it("Escape thường thì huỷ; Escape của bộ gõ đang ghép chữ thì không", () => {
    expect(isCancelKey(press({ key: "Escape", keyCode: 27 }))).toBe(true);
    expect(isCancelKey(press({ key: "Escape", keyCode: 27, isComposing: true }))).toBe(false);
    expect(isCancelKey(press({ key: "Escape", keyCode: 229 }))).toBe(false);
    expect(isCancelKey(press())).toBe(false);
  });
});

describe("newClientKey", () => {
  it("32 ký tự hex thường, mỗi lần một khoá", () => {
    const keys = [newClientKey(), newClientKey()];
    for (const key of keys) expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(new Set(keys).size).toBe(2);
  });
});
