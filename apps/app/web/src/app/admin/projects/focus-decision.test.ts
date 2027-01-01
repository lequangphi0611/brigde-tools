import { describe, expect, it } from "vitest";
import { focusDecision, type FocusState } from "./focus-decision.ts";

const state = (patch: Partial<FocusState> = {}): FocusState => ({ found: false, rowExists: true, failed: false, waited: false, focusFree: true, ...patch });

describe("đích focus đang chờ (018)", () => {
  it("có nút thì focus, chưa có thì đợi", () => {
    expect(focusDecision(state({ found: true, focusFree: false }))).toBe("target");
    expect(focusDecision(state())).toBe("wait");
    expect(focusDecision(state({ found: true, waited: true }))).toBe("target");
  });
  it("đã đợi mà người dùng sang chỗ khác thì bỏ, không cướp focus", () => {
    expect(focusDecision(state({ found: true, waited: true, focusFree: false }))).toBe("drop");
    expect(focusDecision(state({ failed: true, waited: true, focusFree: false }))).toBe("drop");
  });
  it("hàng không còn hay đọc lại lỗi thì về tiêu đề", () => {
    expect(focusDecision(state({ rowExists: false }))).toBe("heading");
    expect(focusDecision(state({ failed: true, waited: true }))).toBe("heading");
  });
});
