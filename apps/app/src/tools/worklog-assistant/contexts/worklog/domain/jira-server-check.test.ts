import { describe, expect, it } from "vitest";
import { cloudVersionNumbersOf, detectedFlavorOf, isCloudJiraVersion, isJiraVersion, jiraServerCheckOf, patSupportOf, serverInfoOf, versionNumbersOf } from "./jira-server-check.ts";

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

// ---- 102: Jira Cloud (D-3, AC-9) ----

describe("isCloudJiraVersion, cloudVersionNumbersOf (102 D-3, AC-9)", () => {
  it("nhận version có hậu tố và version chặt", () => {
    for (const v of ["1001.0.0-SNAPSHOT", "1001.0.0", "1.2.3-rc.1", "8", "9.12.0.1-a.b.c", `${"1".repeat(31)}-SNAPSHOT`]) expect(isCloudJiraVersion(v), v).toBe(true);
  });

  it("từ chối hậu tố rỗng, chữ đầu, khoảng trắng, quá 40 ký tự", () => {
    for (const v of ["1001.0.0-", "x1", "1.2.3 -a", "1.2.3-a b", "1.2.3--a", "1.2.3-a.", "-SNAPSHOT", "", "1.2.3.4.5-a", `${"1".repeat(32)}-SNAPSHOT`, "1.2.3-<b>"]) {
      expect(isCloudJiraVersion(v), v).toBe(false);
    }
  });

  it("phần số đầu", () => {
    expect(cloudVersionNumbersOf("1001.0.0-SNAPSHOT")).toEqual([1001, 0, 0]);
    expect(cloudVersionNumbersOf("1.2.3-rc.1")).toEqual([1, 2, 3]);
    expect(cloudVersionNumbersOf("1001.0.0")).toEqual([1001, 0, 0]);
    expect(cloudVersionNumbersOf("1001.0.0-")).toEqual([]);
  });
});

describe("serverInfoOf (088 D-4, 102 D-3, AC-9)", () => {
  it("version chặt → ok như 088 (Server không đổi)", () => {
    expect(serverInfoOf({ version: "9.12.0" })).toEqual({ kind: "ok", version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: null });
    expect(serverInfoOf({ version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "Server" })).toEqual({ kind: "ok", version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "Server" });
    expect(serverInfoOf({ version: "1001.0.0", deploymentType: "Cloud" })).toEqual({ kind: "ok", version: "1001.0.0", versionNumbers: [1001, 0, 0], deploymentType: "Cloud" });
  });

  it("version có hậu tố chỉ ok khi deploymentType là Cloud (không phân biệt hoa thường)", () => {
    expect(serverInfoOf({ version: "1001.0.0-SNAPSHOT", deploymentType: "Cloud" })).toEqual({ kind: "ok", version: "1001.0.0-SNAPSHOT", versionNumbers: [1001, 0, 0], deploymentType: "Cloud" });
    expect(serverInfoOf({ version: "1001.0.0-SNAPSHOT", deploymentType: "cLoUd", versionNumbers: [1001, 0, 0] })).toEqual({
      kind: "ok",
      version: "1001.0.0-SNAPSHOT",
      versionNumbers: [1001, 0, 0],
      deploymentType: "cLoUd",
    });
    expect(serverInfoOf({ version: "9.12.0-SNAPSHOT" })).toEqual({ kind: "not_jira" });
    expect(serverInfoOf({ version: "9.12.0-SNAPSHOT", deploymentType: "Server" })).toEqual({ kind: "not_jira" });
    expect(serverInfoOf({ version: "9.12.0-SNAPSHOT", deploymentType: "DataCenter" })).toEqual({ kind: "not_jira" });
    expect(serverInfoOf({ version: "1001.0.0-", deploymentType: "Cloud" })).toEqual({ kind: "not_jira" });
    expect(serverInfoOf({ version: "x1", deploymentType: "Cloud" })).toEqual({ kind: "not_jira" });
  });

  it("deploymentType không phải chuỗi ngắn → null (không coi là Cloud)", () => {
    expect(serverInfoOf({ version: "1001.0.0-SNAPSHOT", deploymentType: `Cloud${" ".repeat(20)}` })).toEqual({ kind: "not_jira" });
    expect(serverInfoOf({ version: "1001.0.0-SNAPSHOT", deploymentType: ["Cloud"] })).toEqual({ kind: "not_jira" });
  });

  it("version không phải chuỗi → not_jira; versionNumbers sai → tách từ version", () => {
    expect(serverInfoOf({ version: 9 })).toEqual({ kind: "not_jira" });
    expect(serverInfoOf({})).toEqual({ kind: "not_jira" });
    expect(serverInfoOf({ version: "1001.0.0-SNAPSHOT", deploymentType: "Cloud", versionNumbers: ["1001"] })).toMatchObject({ versionNumbers: [1001, 0, 0] });
  });

  it("jiraServerCheckOf của probe Cloud có hậu tố → ok, pat cloud (không xét phiên bản tối thiểu)", () => {
    const probe = serverInfoOf({ version: "1001.0.0-SNAPSHOT", deploymentType: "Cloud" });
    expect(jiraServerCheckOf(probe)).toEqual({ kind: "ok", version: "1001.0.0-SNAPSHOT", pat: "cloud" });
    expect(patSupportOf({ versionNumbers: [], deploymentType: "Cloud" })).toBe("cloud");
  });
});

describe("detectedFlavorOf (102 D-3, AC-9): loại phát hiện từ kết quả Kiểm tra", () => {
  it.each([
    [{ kind: "ok", version: "1001.0.0-SNAPSHOT", pat: "cloud" }, "cloud"],
    [{ kind: "ok", version: "9.12.0", pat: "supported" }, "server"],
    [{ kind: "ok", version: "8.13.5", pat: "unsupported" }, "server"],
    [{ kind: "auth_required" }, null],
    [{ kind: "redirect" }, null],
    [{ kind: "http", status: 404 }, null],
    [{ kind: "not_jira" }, null],
    [{ kind: "unreachable", reason: "dns" }, null],
  ] as const)("%j → %j", (check, flavor) => {
    expect(detectedFlavorOf(check)).toBe(flavor);
  });
});
