import { describe, expect, it } from "vitest";
import { effectiveClosed } from "./effective-closed.ts";

describe("effectiveClosed (013a AC-12)", () => {
  it("không có board khác → bằng closedHere", () => {
    expect(effectiveClosed(true, [])).toBe(true);
    expect(effectiveClosed(false, [])).toBe(false);
  });
  it("đóng ở đây mà board khác mở → mở", () => {
    expect(effectiveClosed(true, [{ closed: false }])).toBe(false);
  });
  it("đóng ở mọi board → đóng", () => {
    expect(effectiveClosed(true, [{ closed: true }, { closed: true }])).toBe(true);
  });
  it("mở ở đây → mở dù board khác đóng", () => {
    expect(effectiveClosed(false, [{ closed: true }])).toBe(false);
  });
});
