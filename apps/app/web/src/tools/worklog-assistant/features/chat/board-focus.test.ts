import { describe, expect, it } from "vitest";
import { takeBoardFocus } from "./board-focus.ts";

const history = (state: unknown) => {
  const h = { state, replaceState: (next: unknown) => void (h.state = next) };
  return h;
};

describe("takeBoardFocus (192)", () => {
  it("dùng một lần, giữ phần còn lại của mục lịch sử", () => {
    const h = history({ key: "a", worklogBoardFocus: true });
    expect(takeBoardFocus(h)).toBe(true);
    expect(h.state).toEqual({ key: "a" });
    expect(takeBoardFocus(h)).toBe(false);
  });

  it("vào trang bằng lối khác thì không nhảy", () => {
    expect(takeBoardFocus(history(null))).toBe(false);
    expect(takeBoardFocus(history({ key: "a" }))).toBe(false);
  });
});
