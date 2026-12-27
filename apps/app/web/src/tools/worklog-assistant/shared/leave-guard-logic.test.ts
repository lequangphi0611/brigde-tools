import { describe, expect, it } from "vitest";
import { shouldBlockLeave, type LeaveAction, type LeaveLocation } from "./leave-guard-logic.ts";

const RULES = "/worklog-assistant/rules";
const at = (pathname: string, search: Record<string, unknown> = {}): LeaveLocation => ({ pathname, search });
const HISTORY: readonly LeaveAction[] = ["BACK", "FORWARD", "GO"];
const LINKS: readonly LeaveAction[] = ["PUSH", "REPLACE"];
const ALL: readonly LeaveAction[] = [...LINKS, ...HISTORY];

describe("shouldBlockLeave", () => {
  it.each(ALL)("%s: hỏi khi còn thay đổi và sang trang khác", (action) => {
    expect(shouldBlockLeave({ dirty: true, action, from: at(RULES), to: at("/worklog-assistant/day") })).toBe(true);
  });

  it.each(ALL)("%s: không hỏi khi đã lưu", (action) => {
    expect(shouldBlockLeave({ dirty: false, action, from: at(RULES, { set: 1 }), to: at("/worklog-assistant/day") })).toBe(false);
  });

  it.each(LINKS)("%s: không hỏi khi chỉ đổi tham số của cùng trang", (action) => {
    expect(shouldBlockLeave({ dirty: true, action, from: at(RULES, { set: 1 }), to: at(RULES, { set: 2 }) })).toBe(false);
  });

  it.each(HISTORY)("%s: hỏi khi chỉ đổi tham số của cùng trang (191 B3)", (action) => {
    expect(shouldBlockLeave({ dirty: true, action, from: at(RULES, { set: 2 }), to: at(RULES, { set: 1 }) })).toBe(true);
    expect(shouldBlockLeave({ dirty: true, action, from: at(RULES, { set: 2 }), to: at(RULES) })).toBe(true);
  });

  it.each(HISTORY)("%s: không hỏi khi địa chỉ y hệt", (action) => {
    expect(shouldBlockLeave({ dirty: true, action, from: at(RULES, { set: 2 }), to: at(RULES, { set: 2 }) })).toBe(false);
  });

  it.each(ALL.flatMap((action) => ["/login", "/setup"].map((to) => [action, to] as const)))("%s: không giữ người hết phiên khi đích là %s", (action, to) => {
    expect(shouldBlockLeave({ dirty: true, action, from: at(RULES), to: at(to) })).toBe(false);
  });
});
