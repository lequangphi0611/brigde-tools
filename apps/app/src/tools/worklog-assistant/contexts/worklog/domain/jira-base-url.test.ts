import { describe, expect, it } from "vitest";
import { JIRA_BASE_URL_MAX_LENGTH, parseJiraBaseUrl } from "./jira-base-url.ts";

describe("parseJiraBaseUrl (088 D-5, AC-9, AC-10)", () => {
  it.each([
    ["https://jira.example.test", "https://jira.example.test", false],
    ["  https://jira.example.test/jira/  ", "https://jira.example.test/jira", false],
    ["https://JIRA.Example.Test:443/", "https://jira.example.test", false],
    ["https://jira.example.test:8443/jira", "https://jira.example.test:8443/jira", false],
    ["http://jira.example.test", "http://jira.example.test", true],
    ["HTTP://jira.example.test:8080/", "http://jira.example.test:8080", true],
    ["https://jira.example.test/a/b//", "https://jira.example.test/a/b", false],
    ["https://jira.example.test/restful", "https://jira.example.test/restful", false],
    ["https://jira.example.test/jira/rest-api", "https://jira.example.test/jira/rest-api", false],
  ])("nhận %j → %j (insecure=%s)", (raw, url, insecure) => {
    expect(parseJiraBaseUrl(raw)).toEqual({ ok: true, url, insecure });
  });

  it.each([
    ["", "empty"],
    ["   \t ", "empty"],
    ["jira.example.test", "not_absolute"],
    ["/jira", "not_absolute"],
    ["https://", "not_absolute"],
    ["mailto:admin@example.test", "not_absolute"],
    ["ftp://jira.example.test", "bad_scheme"],
    ["javascript://jira.example.test", "bad_scheme"],
    ["https://u:p@jira.example.test", "has_credentials"],
    ["https://u@jira.example.test", "has_credentials"],
    ["https://jira.example.test/?a=1", "has_query"],
    ["https://jira.example.test?", "has_query"],
    ["https://jira.example.test/#x", "has_fragment"],
    ["https://jira.example.test/rest/api/2", "has_rest_path"],
    ["https://jira.example.test/jira/rest", "has_rest_path"],
    ["https://jira.example.test/jira/rest/", "has_rest_path"],
  ])("từ chối %j → %s", (raw, reason) => {
    expect(parseJiraBaseUrl(raw)).toEqual({ ok: false, reason });
  });

  it("lý do đầu tiên gặp theo thứ tự: query trước fragment, query/fragment trước not_absolute, credentials trước rest", () => {
    expect(parseJiraBaseUrl("https://jira.example.test/?a#b")).toEqual({ ok: false, reason: "has_query" });
    expect(parseJiraBaseUrl("jira.example.test?a")).toEqual({ ok: false, reason: "has_query" });
    expect(parseJiraBaseUrl("jira.example.test#a")).toEqual({ ok: false, reason: "has_fragment" });
    expect(parseJiraBaseUrl("ftp://u:p@jira.example.test/rest")).toEqual({ ok: false, reason: "bad_scheme" });
    expect(parseJiraBaseUrl("https://u:p@jira.example.test/rest")).toEqual({ ok: false, reason: "has_credentials" });
  });

  it(`too_long: dài hơn ${JIRA_BASE_URL_MAX_LENGTH} ký tự (sau trim), xét trước mọi lý do khác`, () => {
    const at = (n: number) => `https://jira.example.test/${"a".repeat(n - "https://jira.example.test/".length)}`;
    expect(parseJiraBaseUrl(at(JIRA_BASE_URL_MAX_LENGTH))).toMatchObject({ ok: true });
    expect(parseJiraBaseUrl(`  ${at(JIRA_BASE_URL_MAX_LENGTH)}  `)).toMatchObject({ ok: true });
    expect(parseJiraBaseUrl(at(JIRA_BASE_URL_MAX_LENGTH + 1))).toEqual({ ok: false, reason: "too_long" });
    expect(parseJiraBaseUrl(`${at(JIRA_BASE_URL_MAX_LENGTH + 1)}?q`)).toEqual({ ok: false, reason: "too_long" });
  });

  it("chuẩn hoá idempotent: parse lại giá trị đã chuẩn hoá cho cùng kết quả", () => {
    for (const raw of ["  https://jira.example.test/jira/  ", "http://JIRA.example.test:80/", "https://jira.example.test/a%20b/"]) {
      const first = parseJiraBaseUrl(raw);
      if (!first.ok) throw new Error(raw);
      expect(parseJiraBaseUrl(first.url)).toEqual(first);
    }
  });
});
