import { describe, expect, it } from "vitest";
import { issueLabel } from "./issue-label.ts";

describe("issueLabel", () => {
  it("repo#number, thiếu thì Issue", () => {
    expect(issueLabel({ repo: "acme/web", number: 12 })).toBe("acme/web#12");
    expect(issueLabel({ repo: null, number: 12 })).toBe("Issue");
    expect(issueLabel({ repo: "acme/web", number: null })).toBe("Issue");
  });
});
