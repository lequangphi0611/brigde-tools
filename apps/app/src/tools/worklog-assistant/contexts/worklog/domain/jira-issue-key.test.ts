import { describe, expect, it } from "vitest";
import type { JiraBaseUrl } from "../../../shared/ports/jira-gateway.port.ts";
import { isJiraIssueKey, jiraBrowseUrlOf } from "./jira-issue-key.ts";

describe("isJiraIssueKey, jiraBrowseUrlOf (090 D-3, AC-15)", () => {
  it.each(["ABC-1", "A1_B-99", "OPS-7", "X-123456789012345678", `A${"B".repeat(254)}-1`])("nhận %s", (key) => {
    expect(isJiraIssueKey(key)).toBe(true);
  });

  it.each(["abc-1", "ABC-0", "ABC-01", "ABC1", "ABC-1 ", " ABC-1", "../x-1", "1ABC-1", "_A-1", "ABC-", "-1", "ABC-1/worklog", "ABC-1?x", "ABC-1234567890123456789", `A${"B".repeat(255)}-1`, "", 1, null])(
    "từ chối %j",
    (key) => {
      expect(isJiraIssueKey(key)).toBe(false);
    },
  );

  it("giữ đường dẫn ngữ cảnh", () => {
    expect(jiraBrowseUrlOf("https://jira.example.test/jira" as JiraBaseUrl, "ABC-1")).toBe("https://jira.example.test/jira/browse/ABC-1");
    expect(jiraBrowseUrlOf("https://jira.e2e.test" as JiraBaseUrl, "OPS-7")).toBe("https://jira.e2e.test/browse/OPS-7");
  });

  it("khoá sai → ném (không bao giờ dựng URL từ khoá chưa kiểm)", () => {
    expect(() => jiraBrowseUrlOf("https://jira.example.test" as JiraBaseUrl, "../x-1")).toThrow();
  });
});
