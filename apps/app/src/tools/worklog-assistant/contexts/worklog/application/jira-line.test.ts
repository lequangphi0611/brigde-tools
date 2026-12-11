import { describe, expect, it } from "vitest";
import { jiraLine } from "./jira-line.ts";

describe("dòng [jira] (088 D-7, AC-16)", () => {
  it("URL_SET: chỉ người đặt và scheme", () => {
    expect(jiraLine.urlSet(7, "https")).toBe("[jira] URL_SET by=7 scheme=https");
    expect(jiraLine.urlSet(1, "http")).toBe("[jira] URL_SET by=1 scheme=http");
  });

  it.each([
    [{ kind: "ok", version: "9.12.0", pat: "supported" }, "[jira] SERVER_CHECK result=ok pat=supported"],
    [{ kind: "ok", version: "8.13.5", pat: "unsupported" }, "[jira] SERVER_CHECK result=ok pat=unsupported"],
    [{ kind: "ok", version: "1001.0.0", pat: "cloud" }, "[jira] SERVER_CHECK result=ok pat=cloud"],
    [{ kind: "auth_required" }, "[jira] SERVER_CHECK result=auth_required"],
    [{ kind: "redirect" }, "[jira] SERVER_CHECK result=redirect"],
    [{ kind: "http", status: 404 }, "[jira] SERVER_CHECK result=http status=404"],
    [{ kind: "not_jira" }, "[jira] SERVER_CHECK result=not_jira"],
    [{ kind: "unreachable", reason: "dns" }, "[jira] SERVER_CHECK result=unreachable reason=dns"],
  ] as const)("SERVER_CHECK %j: chỉ mã, không phiên bản", (check, line) => {
    expect(jiraLine.serverCheck(check)).toBe(line);
    expect(jiraLine.serverCheck(check)).not.toMatch(/\d+\.\d+/);
  });
});
