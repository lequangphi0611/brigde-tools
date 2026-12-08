import { describe, expect, it } from "vitest";
import { parseIssueUrl } from "./parse-issue-url.ts";

const HOST = "ghes.example";
const ok = { ok: true, repo: "acme/web", number: 12 };

describe("parseIssueUrl", () => {
  it.each([
    ["https://ghes.example/acme/web/issues/12", "https"],
    ["http://ghes.example/acme/web/issues/12", "http"],
    ["https://GHES.example/acme/web/issues/12", "host hoa thường"],
    ["https://ghes.example/acme/web/issues/12/", "dấu / cuối"],
    ["https://ghes.example/acme/web/issues/12?x=1", "query"],
    ["https://ghes.example/acme/web/issues/12#issuecomment-123", "fragment"],
    ["  https://ghes.example/acme/web/issues/12  ", "khoảng trắng hai đầu"],
  ])("nhận %s (%s)", (text) => {
    expect(parseIssueUrl(text, HOST)).toEqual(ok);
  });

  it("host có cổng phải khớp cổng", () => {
    expect(parseIssueUrl("https://ghes.example:8443/a/b/issues/1", "ghes.example:8443")).toEqual({ ok: true, repo: "a/b", number: 1 });
    expect(parseIssueUrl("https://ghes.example/a/b/issues/1", "ghes.example:8443")).toEqual({ ok: false, reason: "wrong_host" });
  });

  it("host cấu hình viết hoa vẫn khớp", () => {
    expect(parseIssueUrl("https://ghes.example/acme/web/issues/12", "GHES.Example")).toEqual(ok);
  });

  it.each(["abc", "", "   ", "ftp://ghes.example/acme/web/issues/12", "ghes.example/acme/web/issues/12", "https://ghes.example/acme/web/issues/abc", "https://ghes.example/acme/web/issues/0", "https://ghes.example/acme/web/issues/-3", "https://ghes.example/acme/web/issues/1.5"])(
    "invalid_url: %j",
    (text) => {
      expect(parseIssueUrl(text, HOST)).toEqual({ ok: false, reason: "invalid_url" });
    },
  );

  it("số issue vượt Int32 → invalid_url; đúng Int32 tối đa thì nhận", () => {
    expect(parseIssueUrl("https://ghes.example/acme/web/issues/2147483648", HOST)).toEqual({ ok: false, reason: "invalid_url" });
    expect(parseIssueUrl("https://ghes.example/acme/web/issues/99999999999999999999", HOST)).toEqual({ ok: false, reason: "invalid_url" });
    expect(parseIssueUrl("https://ghes.example/acme/web/issues/2147483647", HOST)).toEqual({ ok: true, repo: "acme/web", number: 2147483647 });
  });

  it("wrong_host", () => {
    expect(parseIssueUrl("https://github.com/acme/web/issues/12", HOST)).toEqual({ ok: false, reason: "wrong_host" });
  });

  it.each([
    "https://ghes.example/acme/web/pull/12",
    "https://ghes.example/acme/web/issues",
    "https://ghes.example/acme/web/issues/",
    "https://ghes.example/acme/web",
    "https://ghes.example/acme",
    "https://ghes.example/",
    "https://ghes.example/acme/web/issues/12/extra",
  ])("not_issue_url: %s", (text) => {
    expect(parseIssueUrl(text, HOST)).toEqual({ ok: false, reason: "not_issue_url" });
  });
});
