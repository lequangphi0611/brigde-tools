import { describe, expect, it } from "vitest";
import { isAdminSession } from "./viewer-role.ts";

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
