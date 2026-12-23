import { describe, expect, it } from "vitest";
import { assigneeChange, currentAssignees, isUnassigned, knownAssignees, removedAssignees, sameAssigneeSet } from "./assignee-change.ts";

const set = (logins: string[], total = logins.length) => ({ logins, total });
const twenty = Array.from({ length: 20 }, (_, i) => `u${i}`);

describe("105 AC-3 assigneeChange", () => {
  it("lần quan sát đầu → không thêm", () => {
    expect(assigneeChange(null, set(["a"])).added).toEqual([]);
  });
  it("thêm login mới, giữ chữ như GitHub trả; đổi thứ tự / hoa thường / bỏ bớt → không thêm", () => {
    expect(assigneeChange(set(["a"]), set(["A", "B"])).added).toEqual(["B"]);
    expect(assigneeChange(set(["a", "b"]), set(["b", "a"])).added).toEqual([]);
    expect(assigneeChange(set(["a"]), set([])).added).toEqual([]);
  });
  it("tập bị cắt (trước hoặc sau) → không thêm", () => {
    expect(assigneeChange(set(twenty, 21), set([...twenty.slice(1), "x"], 21)).added).toEqual([]);
    expect(assigneeChange(set(["a"]), set([...twenty], 21)).added).toEqual([]);
  });
  it("removedAssignees, sameAssigneeSet", () => {
    expect(removedAssignees(set(["a", "B"]), set(["b"]))).toEqual(["a"]);
    expect(removedAssignees(set(twenty, 25), set([]))).toEqual([]);
    expect(sameAssigneeSet(set(["a", "B"]), set(["b", "A"]))).toBe(true);
    expect(sameAssigneeSet(set(twenty, 21), set(twenty, 25))).toBe(false);
    expect(sameAssigneeSet(set(["a"]), set(["b"]))).toBe(false);
  });
  it("currentAssignees: tập quan sát, không thì pha chi tiết, không thì rỗng", () => {
    expect(currentAssignees(set(["dn-github"]), ["fake-user"])).toEqual(["dn-github"]);
    expect(currentAssignees(null, ["fake-user"])).toEqual(["fake-user"]);
    expect(currentAssignees(undefined, null)).toEqual([]);
  });
});

describe("134 AC-7 knownAssignees, isUnassigned", () => {
  it("tập quan sát thắng pha chi tiết; không có cả hai → không biết", () => {
    expect(knownAssignees(set(["alice"]), [])).toEqual(["alice"]);
    expect(knownAssignees(null, ["bob"])).toEqual(["bob"]);
    expect(knownAssignees(undefined, [])).toEqual([]);
    expect(knownAssignees(undefined, null)).toBeNull();
  });
  it("chưa assign: tập quan sát rỗng total 0, hoặc pha chi tiết rỗng; tập bị cắt hay không biết thì không", () => {
    expect(isUnassigned(set([]), null)).toBe(true);
    expect(isUnassigned(set([], 3), null)).toBe(false);
    expect(isUnassigned(set(["a"]), [])).toBe(false);
    expect(isUnassigned(null, [])).toBe(true);
    expect(isUnassigned(null, ["a"])).toBe(false);
    expect(isUnassigned(undefined, null)).toBe(false);
  });
});
