import { describe, expect, it } from "vitest";
import { isJiraVersion, jiraServerCheckOf, patSupportOf, versionNumbersOf } from "./jira-server-check.ts";

describe("patSupportOf (088 D-5, AC-12)", () => {
  it.each([
    [[8, 14], "Server", "supported"],
    [[8, 14, 0], "Server", "supported"],
    [[8, 20, 1], null, "supported"],
    [[9, 0], "Server", "supported"],
    [[9, 12, 0], "Server", "supported"],
    [[10, 3, 0], "DataCenter", "supported"],
    [[8, 13, 5], "Server", "unsupported"],
    [[8], "Server", "unsupported"],
    [[7, 99, 99], "Server", "unsupported"],
    [[], "Server", "unsupported"],
    [[1001, 0, 0], "Cloud", "cloud"],
    [[1001, 0, 0], "cLoUd", "cloud"],
    [[7, 0], "Cloud", "cloud"],
  ] as const)("%j %j → %s", (versionNumbers, deploymentType, expected) => {
    expect(patSupportOf({ versionNumbers, deploymentType })).toBe(expected);
  });
});

describe("versionNumbersOf / isJiraVersion", () => {
  it("tách số từ version", () => {
    expect(versionNumbersOf("9.12.0")).toEqual([9, 12, 0]);
    expect(versionNumbersOf("8")).toEqual([8]);
    expect(versionNumbersOf("8.14.0.1")).toEqual([8, 14, 0, 1]);
    expect(versionNumbersOf("9.12.0-SNAPSHOT")).toEqual([]);
    expect(versionNumbersOf("")).toEqual([]);
  });

  it("dạng phiên bản: ^\\d+(\\.\\d+){0,3}$, tối đa 40 ký tự", () => {
    for (const v of ["9.12.0", "8", "8.14.0.1", "1001.0.0"]) expect(isJiraVersion(v)).toBe(true);
    for (const v of ["", "9.12.0.1.2", "v9", "9.12.0-SNAPSHOT", "9..1", " 9.1", `${"1".repeat(41)}`, "<b>9</b>"]) expect(isJiraVersion(v)).toBe(false);
    expect(isJiraVersion("1".repeat(40))).toBe(true);
  });
});

describe("jiraServerCheckOf (088 D-2): DTO kết quả Kiểm tra, không mang URL/host/thân", () => {
  it.each([
    [{ kind: "ok", version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "Server" }, { kind: "ok", version: "9.12.0", pat: "supported" }],
    [{ kind: "ok", version: "8.13.5", versionNumbers: [8, 13, 5], deploymentType: null }, { kind: "ok", version: "8.13.5", pat: "unsupported" }],
    [{ kind: "ok", version: "1001.0.0", versionNumbers: [1001, 0, 0], deploymentType: "Cloud" }, { kind: "ok", version: "1001.0.0", pat: "cloud" }],
    [{ kind: "auth_required", status: 401 }, { kind: "auth_required" }],
    [{ kind: "auth_required", status: 403 }, { kind: "auth_required" }],
    [{ kind: "redirect", status: 302 }, { kind: "redirect" }],
    [{ kind: "http", status: 404 }, { kind: "http", status: 404 }],
    [{ kind: "not_jira" }, { kind: "not_jira" }],
    [{ kind: "unreachable", reason: "tls" }, { kind: "unreachable", reason: "tls" }],
  ] as const)("%j → %j", (probe, dto) => {
    expect(jiraServerCheckOf(probe)).toEqual(dto);
  });
});
