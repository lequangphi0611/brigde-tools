import { describe, expect, it } from "vitest";
import { WORKLOG_DESCRIPTION_MAX_LENGTH, cloudWorklogOf, jiraIssueSummaryOf, jiraWorklogOf, worklogDescriptionOf } from "./jira-worklog.ts";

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
  it("chỉ giữ trường của D-3 (+ comment dạng chữ, 113)", () => {
    expect(jiraWorklogOf(RAW, "ABC-1", "Sửa lỗi")).toEqual({
      id: "10001",
      issueKey: "ABC-1",
      issueSummary: "Sửa lỗi",
      author: { key: "JIRAUSER10101", name: "mai.jira" },
      startedAt: "2026-12-11T02:00:00.000Z",
      timeSpentSeconds: 7200,
      comment: "secret comment",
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
      comment: null,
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

// ---- 113: description worklog (D-1, AC-7) ----
describe("worklogDescriptionOf (113 D-1)", () => {
  it.each([
    ["Sửa form", "Sửa form"],
    ["  a\r\nb\rc  ", "a\nb\nc"],
    ["a\tb", "a b"],
    ["a\u0000b\u007f\u0085c", "abc"],
    ["e\u0301", "\u00e9"],
    ["  Review PR sao-mai/web#15\r\nvà họp với team <b>QA</b>  ", "Review PR sao-mai/web#15\nvà họp với team <b>QA</b>"],
    ["dòng 1\n\ndòng 3", "dòng 1\n\ndòng 3"],
    ["a  b", "a  b"],
  ])("%j → %j", (raw, expected) => {
    expect(worklogDescriptionOf(raw)).toBe(expected);
  });

  it("rỗng / chỉ khoảng trắng / không phải chuỗi → null", () => {
    for (const raw of ["", "   ", "\n", "\t\r\n", "\u0000", 42, null, undefined, {}, [], true]) expect(worklogDescriptionOf(raw)).toBeNull();
  });

  it("trần 1000 điểm mã: đúng 1000 giữ nguyên (emoji, chữ Nhật); 1001 → 1000 đầu + …", () => {
    expect(WORKLOG_DESCRIPTION_MAX_LENGTH).toBe(1000);
    const exact = `テスト🙂${"a".repeat(996)}`;
    expect([...exact]).toHaveLength(1000);
    expect(worklogDescriptionOf(exact)).toBe(exact);
    const over = `${exact}🙂`;
    expect(worklogDescriptionOf(over)).toBe(`${exact}…`);
    const long = `🙂${"x".repeat(1199)}`;
    const cut = worklogDescriptionOf(long);
    expect([...(cut ?? "")]).toHaveLength(1001);
    expect(cut?.endsWith("x…")).toBe(true);
  });
});

describe("jiraWorklogOf / cloudWorklogOf: comment (113 D-1, AC-7)", () => {
  it("comment chuỗi → đã chuẩn hoá", () => {
    expect(jiraWorklogOf({ ...RAW, comment: "  a\r\nb  " }, "ABC-1", null)?.comment).toBe("a\nb");
  });
  it("comment vắng / số / object / rỗng → comment null, worklog vẫn hợp lệ", () => {
    for (const comment of [undefined, 42, { type: "x" }, [], "   ", null]) {
      const w = jiraWorklogOf({ ...RAW, comment }, "ABC-1", "Sửa lỗi");
      expect(w).not.toBeNull();
      expect(w).toMatchObject({ id: "10001", timeSpentSeconds: 7200, author: { key: "JIRAUSER10101", name: "mai.jira" }, comment: null });
    }
  });
  it("started sai dạng vẫn → null dù comment hợp lệ", () => {
    expect(jiraWorklogOf({ ...RAW, started: "x", comment: "ok" }, "ABC-1", null)).toBeNull();
  });
  it("cloudWorklogOf: comment chuỗi (đã chuyển từ ADF) → đã chuẩn hoá; không phải chuỗi → null; tác giả accountId như 102", () => {
    const base = { id: "20001", started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 3600, author: { accountId: "a1" } };
    expect(cloudWorklogOf({ ...base, comment: "Sửa form\r\nsao-mai/web#12 " }, "SM-1", null)).toMatchObject({
      author: { key: "a1", name: null },
      comment: "Sửa form\nsao-mai/web#12",
    });
    expect(cloudWorklogOf({ ...base, comment: { type: "x", content: [] } }, "SM-1", null)?.comment).toBeNull();
    expect(cloudWorklogOf({ ...base, comment: 42 }, "SM-1", null)?.comment).toBeNull();
    expect(cloudWorklogOf(base, "SM-1", null)?.comment).toBeNull();
  });
});
