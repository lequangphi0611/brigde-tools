import { describe, expect, it } from "vitest";
import { shouldBlockLeave } from "./leave-guard-logic.ts";

const from = "/worklog-assistant/rules";

describe("shouldBlockLeave", () => {
  it("hỏi khi còn thay đổi và sang trang khác", () => {
    expect(shouldBlockLeave({ dirty: true, from, to: "/worklog-assistant/day" })).toBe(true);
  });

  it("không hỏi khi đã lưu", () => {
    expect(shouldBlockLeave({ dirty: false, from, to: "/worklog-assistant/day" })).toBe(false);
  });

  it("không hỏi khi chỉ đổi tham số của cùng trang", () => {
    expect(shouldBlockLeave({ dirty: true, from, to: from })).toBe(false);
  });

  it.each(["/login", "/setup"])("không giữ người hết phiên khi đích là %s", (to) => {
    expect(shouldBlockLeave({ dirty: true, from, to })).toBe(false);
  });
});
