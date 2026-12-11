import { describe, expect, it } from "vitest";
import { decideIdentityLink, jiraIdentityOf } from "./jira-identity.ts";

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
