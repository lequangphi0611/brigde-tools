import { describe, expect, it } from "vitest";
import { formatOpenIssueLine } from "./open-issue-line.ts";

describe("formatOpenIssueLine", () => {
  it("mỗi kết quả một dòng, chỉ mã và số", () => {
    expect(formatOpenIssueLine({ kind: "opened", issueId: "I_secret", events: 2 })).toBe("[open-issue] OK events=2");
    expect(formatOpenIssueLine({ kind: "issue_not_found" })).toBe("[open-issue] NOT_FOUND");
    expect(formatOpenIssueLine({ kind: "issue_not_on_board" })).toBe("[open-issue] NOT_ON_BOARD");
    expect(formatOpenIssueLine({ kind: "out_of_scope" })).toBe("[open-issue] OUT_OF_SCOPE"); // 117 AC-12
    expect(formatOpenIssueLine({ kind: "invalid_url", reason: "wrong_host" })).toBe("[open-issue] INVALID reason=wrong_host");
    expect(formatOpenIssueLine({ kind: "github_failed", reason: "not_authenticated" })).toBe("[open-issue] FAIL reason=not_authenticated");
  });

  it("không chứa id", () => {
    expect(formatOpenIssueLine({ kind: "opened", issueId: "I_secret", events: 0 })).not.toContain("I_secret");
  });
});
