import { describe, expect, it } from "vitest";
import { trapTarget } from "./panel-focus.ts";

describe("trapTarget", () => {
  it("không có phần tử focus được thì để mặc định", () => {
    expect(trapTarget(0, -1, false)).toBeNull();
  });
  it("Tab ở phần tử cuối quay về đầu; Shift+Tab ở đầu nhảy về cuối", () => {
    expect(trapTarget(3, 2, false)).toBe("first");
    expect(trapTarget(3, 0, true)).toBe("last");
  });
  it("ở giữa dãy thì để trình duyệt tự đi", () => {
    expect(trapTarget(3, 1, false)).toBeNull();
    expect(trapTarget(3, 1, true)).toBeNull();
    expect(trapTarget(3, 0, false)).toBeNull();
  });
  it("focus ngoài dãy (gốc hộp thoại, body): Tab vào đầu, Shift+Tab vào cuối", () => {
    expect(trapTarget(3, -1, false)).toBe("first");
    expect(trapTarget(3, -1, true)).toBe("last");
  });
  it("focus ở phần tử trong panel nhưng ngoài dãy (vd. vùng cuộn được): để trình duyệt tự đi", () => {
    expect(trapTarget(3, -1, false, true)).toBeNull();
    expect(trapTarget(3, -1, true, true)).toBeNull();
  });
  it("một phần tử duy nhất: luôn giữ ở đó", () => {
    expect(trapTarget(1, 0, false)).toBe("first");
    expect(trapTarget(1, 0, true)).toBe("last");
  });
});
