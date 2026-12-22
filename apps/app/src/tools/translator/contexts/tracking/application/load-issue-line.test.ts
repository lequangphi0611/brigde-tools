import { describe, expect, it } from "vitest";
import { formatLoadIssueLine } from "./load-issue-line.ts";

describe("formatLoadIssueLine (023 AC-8)", () => {
  it("mỗi kết quả một dòng, chỉ mã và số", () => {
    expect(formatLoadIssueLine({ kind: "opened", issueId: "I_secret", events: 1 })).toBe("[load-issue] OK events=1");
    expect(formatLoadIssueLine({ kind: "issue_not_found" })).toBe("[load-issue] NOT_FOUND");
    expect(formatLoadIssueLine({ kind: "issue_unavailable" })).toBe("[load-issue] UNAVAILABLE");
    expect(formatLoadIssueLine({ kind: "out_of_scope" })).toBe("[load-issue] OUT_OF_SCOPE"); // 117 AC-12
    expect(formatLoadIssueLine({ kind: "github_failed", reason: "network" })).toBe("[load-issue] FAIL reason=network");
  });

  it("không chứa id", () => {
    expect(formatLoadIssueLine({ kind: "opened", issueId: "I_secret", events: 0 })).not.toContain("I_secret");
  });
});
