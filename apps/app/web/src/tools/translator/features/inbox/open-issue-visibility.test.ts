import { describe, expect, it } from "vitest";
import { showOpenIssueForm } from "./open-issue-visibility.ts";

describe("117 AC-13 showOpenIssueForm", () => {
  it("admin luôn hiện; member chỉ khi đã biết có board", () => {
    expect(showOpenIssueForm({ isAdmin: true, noBoard: false })).toBe(true);
    expect(showOpenIssueForm({ isAdmin: true, noBoard: true })).toBe(true);
    expect(showOpenIssueForm({ isAdmin: false, noBoard: false })).toBe(true);
    expect(showOpenIssueForm({ isAdmin: false, noBoard: true })).toBe(false);
  });
});
