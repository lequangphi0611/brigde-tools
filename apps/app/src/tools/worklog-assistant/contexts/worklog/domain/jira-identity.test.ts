import { describe, expect, it } from "vitest";
import { cloudIdentityOf, decideIdentityLink, isJiraAccountId, jiraIdentityOf } from "./jira-identity.ts";

describe("jiraIdentityOf (089 D-1, AC-18)", () => {
  it("giữ key, name, displayName đúng dạng", () => {
    expect(jiraIdentityOf({ key: "JIRAUSER10101", name: "mai.jira", displayName: "Mai Nguyen (Jira)" })).toEqual({ key: "JIRAUSER10101", name: "mai.jira", displayName: "Mai Nguyen (Jira)" });
    expect(jiraIdentityOf({ key: "k".repeat(255), name: "ê-ñ", displayName: "d".repeat(255) })).toEqual({ key: "k".repeat(255), name: "ê-ñ", displayName: "d".repeat(255) });
  });

  it.each([
    ["key rỗng", { key: "", name: "n" }],
    ["name rỗng", { key: "k", name: "" }],
    ["key > 255", { key: "k".repeat(256), name: "n" }],
    ["name > 255", { key: "k", name: "n".repeat(256) }],
    ["key có ký tự điều khiển", { key: "k\u0001", name: "n" }],
    ["name có xuống dòng", { key: "k", name: "n\n" }],
    ["name có C1", { key: "k", name: "n\u0085" }],
    ["key không phải chuỗi", { key: 10101, name: "n" }],
    ["thiếu name", { key: "k" }],
  ])("%s → null", (_name, raw) => {
    expect(jiraIdentityOf(raw)).toBeNull();
  });

  it.each([
    ["vắng", undefined],
    ["null", null],
    ["số", 1],
    ["rỗng", ""],
    ["> 255", "d".repeat(256)],
    ["có ký tự điều khiển", "Mai\u0007"],
    ["có ký tự đảo chiều", "Mai\u202e"],
    ["có zero-width", "Ma\u200bi"],
  ])("displayName %s → null", (_name, displayName) => {
    expect(jiraIdentityOf({ key: "k", name: "n", displayName })).toEqual({ key: "k", name: "n", displayName: null });
  });
});

describe("decideIdentityLink (089 D-1, AC-18)", () => {
  const identity = { key: "JIRAUSER10101", name: "mai", displayName: null };
  it("chưa có liên kết, key chưa ai giữ → create", () => {
    expect(decideIdentityLink(null, null, identity)).toBe("create");
  });
  it("chưa có liên kết, key thuộc người khác → linked_elsewhere", () => {
    expect(decideIdentityLink(null, 7, identity)).toBe("linked_elsewhere");
  });
  it("có liên kết cùng key → keep", () => {
    expect(decideIdentityLink({ jiraKey: "JIRAUSER10101" }, 3, identity)).toBe("keep");
  });
  it("có liên kết khác key → mismatch (kể cả khi key mới chưa ai giữ hay thuộc người khác)", () => {
    expect(decideIdentityLink({ jiraKey: "JIRAUSER10102" }, null, identity)).toBe("mismatch");
    expect(decideIdentityLink({ jiraKey: "JIRAUSER10102" }, 7, identity)).toBe("mismatch");
  });
  it("so khoá phân biệt hoa thường (không chuẩn hoá key)", () => {
    expect(decideIdentityLink({ jiraKey: "jirauser10101" }, null, identity)).toBe("mismatch");
  });
});

// ---- 102: Jira Cloud (D-6, AC-9) ----

describe("isJiraAccountId, cloudIdentityOf (102 D-6, AC-9)", () => {
  it("accountId hợp lệ: ^[A-Za-z0-9:_-]{1,128}$", () => {
    for (const v of ["712020:e2e-mai-0001", "5b10ac8d82e05b22cc7d4ef5", "a", "A_b-c:9", "x".repeat(128)]) expect(isJiraAccountId(v), v).toBe(true);
    for (const v of ["", "x".repeat(129), "712020:mai 1", "mai@x", "mai/1", "ê", "a\n", 712020, null, undefined]) expect(isJiraAccountId(v), String(v)).toBe(false);
  });

  it("chuẩn hoá: key = name = accountId; displayName như jiraIdentityOf", () => {
    expect(cloudIdentityOf({ accountId: "712020:e2e-mai-0001", displayName: "Mai Nguyễn" })).toEqual({ key: "712020:e2e-mai-0001", name: "712020:e2e-mai-0001", displayName: "Mai Nguyễn" });
    expect(cloudIdentityOf({ accountId: "712020:e2e-mai-0001" })).toEqual({ key: "712020:e2e-mai-0001", name: "712020:e2e-mai-0001", displayName: null });
    for (const displayName of [null, 1, "", "d".repeat(256), "Mai‮"]) {
      expect(cloudIdentityOf({ accountId: "a1", displayName })).toEqual({ key: "a1", name: "a1", displayName: null });
    }
  });

  it("accountId sai/vắng → null (adapter: not_jira); key/name của Server không thay được accountId", () => {
    expect(cloudIdentityOf({ accountId: "mai 1", displayName: "Mai" })).toBeNull();
    expect(cloudIdentityOf({ displayName: "Mai" })).toBeNull();
    expect(cloudIdentityOf({ key: "JIRAUSER1", name: "mai" } as never)).toBeNull();
  });
});

describe("decideIdentityLink theo loại Jira (102 D-6, AC-9)", () => {
  const cloud = { key: "712020:e2e-mai-0001", name: "712020:e2e-mai-0001", displayName: "Mai" };
  it("liên kết khác loại → relink (key mới chưa ai giữ, hoặc là key của chính liên kết đó)", () => {
    expect(decideIdentityLink({ jiraKey: "mai.k" }, null, cloud, "cloud")).toBe("relink");
    expect(decideIdentityLink({ jiraKey: "mai.k", flavor: "server" }, null, cloud, "cloud")).toBe("relink");
    expect(decideIdentityLink({ jiraKey: "712020:e2e-mai-0001", flavor: "cloud" }, null, { key: "mai.k", name: "mai", displayName: null }, "server")).toBe("relink");
    expect(decideIdentityLink({ jiraKey: cloud.key, flavor: "server" }, 7, cloud, "cloud")).toBe("relink");
  });
  it("liên kết khác loại, key mới thuộc người khác → linked_elsewhere", () => {
    expect(decideIdentityLink({ jiraKey: "mai.k" }, 9, cloud, "cloud")).toBe("linked_elsewhere");
  });
  it("cùng loại: keep / mismatch như 089 (Cloud lẫn Server)", () => {
    expect(decideIdentityLink({ jiraKey: cloud.key, flavor: "cloud" }, 7, cloud, "cloud")).toBe("keep");
    expect(decideIdentityLink({ jiraKey: "712020:e2e-khac-0003", flavor: "cloud" }, null, cloud, "cloud")).toBe("mismatch");
    expect(decideIdentityLink({ jiraKey: "712020:e2e-khac-0003", flavor: "cloud" }, 9, cloud, "cloud")).toBe("mismatch");
    expect(decideIdentityLink({ jiraKey: "mai.k", flavor: "server" }, null, { key: "mai.k", name: "m", displayName: null }, "server")).toBe("keep");
  });
  it("chưa có liên kết: create / linked_elsewhere như 089 với mọi loại", () => {
    expect(decideIdentityLink(null, null, cloud, "cloud")).toBe("create");
    expect(decideIdentityLink(null, 9, cloud, "cloud")).toBe("linked_elsewhere");
  });
});
