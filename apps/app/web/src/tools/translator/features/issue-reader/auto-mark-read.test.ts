import { describe, expect, it } from "vitest";
import { shouldAutoMarkRead } from "./auto-mark-read.ts";

const base = { contentsLoaded: true, unread: true, suppressed: false, visible: true };

describe("shouldAutoMarkRead", () => {
  it("chưa đọc + đang xem → có", () => expect(shouldAutoMarkRead(base)).toBe(true));
  it("đã đọc → không", () => expect(shouldAutoMarkRead({ ...base, unread: false })).toBe(false));
  it("vừa đánh dấu chưa đọc → không", () => expect(shouldAutoMarkRead({ ...base, suppressed: true })).toBe(false));
  it("tab ẩn → không", () => expect(shouldAutoMarkRead({ ...base, visible: false })).toBe(false));
  it("issue chưa tải nội dung → không", () => expect(shouldAutoMarkRead({ ...base, contentsLoaded: false })).toBe(false));
  it("103 AC-9: không còn tham số vai trò, member cũng tự đánh dấu", () =>
    expect(shouldAutoMarkRead({ contentsLoaded: true, unread: true, suppressed: false, visible: true })).toBe(true));
});
