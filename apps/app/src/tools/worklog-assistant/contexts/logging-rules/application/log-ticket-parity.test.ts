import { describe, expect, it } from "vitest";
// Test được import chéo context (093 D-1; L8/L9 chỉ áp cho code không phải test). Đặt ở application/ vì L7 cấm domain/ (kể cả test)
// import domain context khác.
import { isJiraIssueKey } from "../../worklog/domain/jira-issue-key.ts";
import { parseLogTicket } from "../domain/project-mapping.ts";

/** Cùng bảng ca với `jira-issue-key.test.ts` của Worklog (090) + ca chữ thường / khoảng trắng hai đầu. */
const CASES = [
  "ABC-1", "A1_B-99", "OPS-7", "X-123456789012345678", `A${"B".repeat(254)}-1`,
  "abc-1", "ABC-0", "ABC-01", "ABC1", "ABC-1 ", " ABC-1", "../x-1", "1ABC-1", "_A-1", "ABC-", "-1", "ABC-1/worklog", "ABC-1?x",
  "ABC-1234567890123456789", `A${"B".repeat(255)}-1`, "",
  "smlog-1", "  smlog-2\t", "SM 2", "a1_b-99", "ß-1", "ABC-1\n", "ABC—1",
];

describe("093 parseLogTicket ≡ isJiraIssueKey của Worklog sau trim + chữ hoa (D-1, AC-9)", () => {
  it.each(CASES)("%j", (raw) => {
    const normalized = raw.trim().toUpperCase();
    expect(parseLogTicket(raw)).toBe(isJiraIssueKey(normalized) ? normalized : null);
  });

  it("bảng ca có cả nhận lẫn từ chối", () => {
    const accepted = CASES.filter((c) => parseLogTicket(c) !== null);
    expect(accepted.length).toBeGreaterThan(5);
    expect(CASES.length - accepted.length).toBeGreaterThan(10);
  });
});
