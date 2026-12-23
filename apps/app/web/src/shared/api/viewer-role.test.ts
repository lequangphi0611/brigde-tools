import { describe, expect, it } from "vitest";
import { isAdminSession, sessionUsername } from "./viewer-role.ts";

describe("061 isAdminSession", () => {
  const user = (role: string) => ({ state: "authenticated", user: { role } });
  it("chỉ admin đã đăng nhập", () => {
    expect(isAdminSession(user("admin"))).toBe(true);
    expect(isAdminSession(user("member"))).toBe(false);
  });
  it("chưa biết phiên / ẩn danh → false", () => {
    expect(isAdminSession(undefined)).toBe(false);
    expect(isAdminSession(null)).toBe(false);
    expect(isAdminSession({ state: "anonymous" })).toBe(false);
  });
});

describe("145 sessionUsername", () => {
  it("username của phiên đã đăng nhập, còn lại null", () => {
    expect(sessionUsername({ state: "authenticated", user: { username: "mai" } })).toBe("mai");
    expect(sessionUsername({ state: "anonymous" })).toBeNull();
    expect(sessionUsername(undefined)).toBeNull();
  });
});
