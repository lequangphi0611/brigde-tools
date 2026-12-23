import { describe, expect, it } from "vitest";
import { ALLOWED_SLACK_USER_SCOPES, parseSlackScopeHeader, printableScope, slackScopeCheck } from "./slack-scopes.ts";

describe("kiểm scope (170 AC-3)", () => {
  it("đúng năm scope chỉ đọc", () => {
    expect([...ALLOWED_SLACK_USER_SCOPES]).toEqual(["channels:read", "groups:read", "channels:history", "groups:history", "users:read"]);
    expect(slackScopeCheck([...ALLOWED_SLACK_USER_SCOPES].reverse())).toEqual({ kind: "ok" });
  });

  it("scope thừa (kể cả scope nền) bị từ chối, liệt kê scope thừa", () => {
    expect(slackScopeCheck([...ALLOWED_SLACK_USER_SCOPES, "identify", "chat:write", "identify"])).toEqual({ kind: "extra", extra: ["identify", "chat:write"] });
  });

  it("thiếu scope: liệt kê scope thiếu", () => {
    expect(slackScopeCheck(["channels:read", "channels:history", "users:read"])).toEqual({ kind: "missing", missing: ["groups:read", "groups:history"] });
  });

  it("không có header thì không đọc được", () => {
    expect(slackScopeCheck(null)).toEqual({ kind: "unreadable" });
    expect(slackScopeCheck(parseSlackScopeHeader(null))).toEqual({ kind: "unreadable" });
  });

  it("tách header có khoảng trắng; chuỗi rỗng là không scope nào", () => {
    expect(parseSlackScopeHeader("channels:read, groups:read,,users:read ")).toEqual(["channels:read", "groups:read", "users:read"]);
    expect(parseSlackScopeHeader("")).toEqual([]);
  });

  it("tên scope lạ không in thẳng ra màn hình", () => {
    expect(printableScope("chat:write")).toBe("chat:write");
    expect(printableScope("identity.basic")).toBe("identity.basic");
    expect(printableScope("\u001b[31mx")).toBe("other");
    expect(printableScope("A".repeat(41))).toBe("other");
    expect(printableScope("")).toBe("other");
  });
});
