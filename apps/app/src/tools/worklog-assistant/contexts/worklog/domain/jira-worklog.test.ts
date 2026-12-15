import { describe, expect, it } from "vitest";
import { cloudWorklogOf, jiraIssueSummaryOf, jiraWorklogOf } from "./jira-worklog.ts";

const RAW = {
  self: "https://jira.example.test/rest/api/2/issue/10001/worklog/10001",
  author: { self: "x", key: "JIRAUSER10101", name: "mai.jira", displayName: "Mai", emailAddress: "mai@example.test", avatarUrls: {} },
  updateAuthor: { key: "JIRAUSER1" },
  comment: "secret comment",
  created: "2026-12-11T09:05:00.000+0700",
  started: "2026-12-11T09:00:00.000+0700",
  timeSpent: "2h",
  timeSpentSeconds: 7200,
  id: "10001",
  issueId: "10001",
};

describe("jiraWorklogOf (090 D-3, D-4)", () => {
  it("chỉ giữ trường của D-3", () => {
    expect(jiraWorklogOf(RAW, "ABC-1", "Sửa lỗi")).toEqual({
      id: "10001",
      issueKey: "ABC-1",
      issueSummary: "Sửa lỗi",
      author: { key: "JIRAUSER10101", name: "mai.jira" },
      startedAt: "2026-12-11T02:00:00.000Z",
      timeSpentSeconds: 7200,
    });
  });

  it("id số nguyên → chuỗi; author vắng/sai → null", () => {
    expect(jiraWorklogOf({ ...RAW, id: 10001, author: undefined }, "ABC-1", null)).toMatchObject({ id: "10001", author: { key: null, name: null } });
    expect(jiraWorklogOf({ ...RAW, author: { key: "", name: "n\u0000" } }, "ABC-1", null)?.author).toEqual({ key: null, name: null });
    expect(jiraWorklogOf({ ...RAW, author: { name: "mai.jira" } }, "ABC-1", null)?.author).toEqual({ key: null, name: "mai.jira" });
    expect(jiraWorklogOf({ ...RAW, author: "mai" }, "ABC-1", null)?.author).toEqual({ key: null, name: null });
    expect(jiraWorklogOf({ ...RAW, timeSpentSeconds: 0 }, "ABC-1", null)?.timeSpentSeconds).toBe(0);
  });

  it("author.key có mặt nhưng sai dạng → bỏ cả name (không rơi về so name)", () => {
    for (const key of ["", "a\u0000b", 123, null, {}, "x".repeat(256)]) {
      expect(jiraWorklogOf({ ...RAW, author: { key, name: "mai.jira" } }, "ABC-1", null)?.author).toEqual({ key: null, name: null });
    }
  });

  it.each([
    ["không phải object", "x"],
    ["mảng", [RAW]],
    ["null", null],
    ["thiếu id", { ...RAW, id: undefined }],
    ["id chữ", { ...RAW, id: "a1" }],
    ["id âm", { ...RAW, id: -1 }],
    ["id thập phân", { ...RAW, id: 1.5 }],
    ["id rỗng", { ...RAW, id: "" }],
    ["thiếu started", { ...RAW, started: undefined }],
    ["started sai dạng", { ...RAW, started: "2026-12-11 09:00" }],
    ["started thiếu offset", { ...RAW, started: "2026-12-11T09:00:00.000" }],
    ["started quá dài", { ...RAW, started: `2026-12-11T09:00:00.000+0700${" ".repeat(64)}` }],
    ["timeSpentSeconds chuỗi", { ...RAW, timeSpentSeconds: "7200" }],
    ["timeSpentSeconds âm", { ...RAW, timeSpentSeconds: -1 }],
    ["timeSpentSeconds thập phân", { ...RAW, timeSpentSeconds: 1.5 }],
    ["thiếu timeSpentSeconds", { ...RAW, timeSpentSeconds: undefined }],
  ])("%s → null", (_name, raw) => {
    expect(jiraWorklogOf(raw, "ABC-1", null)).toBeNull();
  });
});

describe("jiraIssueSummaryOf (090 D-3)", () => {
  it("1–255 ký tự không ký tự điều khiển; sai/vắng/rỗng → null", () => {
    expect(jiraIssueSummaryOf("Sửa lỗi đăng nhập")).toBe("Sửa lỗi đăng nhập");
    expect(jiraIssueSummaryOf("s".repeat(255))).toBe("s".repeat(255));
    for (const bad of [undefined, null, 1, "", "s".repeat(256), "a\nb", "a‮b"]) expect(jiraIssueSummaryOf(bad)).toBeNull();
  });
});

// ---- 102: worklog Jira Cloud (D-6, AC-9) ----
describe("cloudWorklogOf (102 D-6): tác giả theo accountId", () => {
  const base = { id: "10001", started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 5400 };
  it("author.accountId → { key: accountId, name: null }; key/name của Cloud (nếu có) bị bỏ", () => {
    expect(cloudWorklogOf({ ...base, author: { accountId: "712020:e2e-mai-0001", displayName: "Mai", emailAddress: "mai@example.test" } }, "SM-1", "S")).toEqual({
      id: "10001",
      issueKey: "SM-1",
      issueSummary: "S",
      author: { key: "712020:e2e-mai-0001", name: null },
      startedAt: "2026-12-11T02:00:00.000Z",
      timeSpentSeconds: 5400,
    });
    expect(cloudWorklogOf({ ...base, author: { accountId: "a1", key: "mai.k", name: "mai" } }, "SM-1", null)?.author).toEqual({ key: "a1", name: null });
  });
  it("không tác giả / không accountId → author { null, null }", () => {
    expect(cloudWorklogOf(base, "SM-1", null)?.author).toEqual({ key: null, name: null });
    expect(cloudWorklogOf({ ...base, author: { key: "mai.k", name: "mai" } }, "SM-1", null)?.author).toEqual({ key: null, name: null });
    expect(cloudWorklogOf({ ...base, author: null }, "SM-1", null)?.author).toEqual({ key: null, name: null });
  });
  it("accountId có mặt mà sai dạng → null (adapter: not_jira)", () => {
    for (const accountId of ["", "mai 1", 7, null, "x".repeat(129)]) expect(cloudWorklogOf({ ...base, author: { accountId } }, "SM-1", null)).toBeNull();
  });
  it("các trường khác kiểm như jiraWorklogOf", () => {
    expect(cloudWorklogOf({ ...base, id: "abc", author: { accountId: "a1" } }, "SM-1", null)).toBeNull();
    expect(cloudWorklogOf([base], "SM-1", null)).toBeNull();
  });
});
