import { describe, expect, it } from "vitest";
import { accountStatusOf, loginLockDecision, memberActionDecision, type MemberAction } from "./account-admin.ts";

describe("033 AC-1 trạng thái tài khoản và quyết định thao tác", () => {
  it("accountStatusOf: locked ưu tiên", () => {
    expect(accountStatusOf({ lockedAt: "x", mustChangePassword: true })).toBe("locked");
    expect(accountStatusOf({ lockedAt: "x", mustChangePassword: false })).toBe("locked");
    expect(accountStatusOf({ lockedAt: null, mustChangePassword: true })).toBe("password_change_required");
    expect(accountStatusOf({ lockedAt: null, mustChangePassword: false })).toBe("active");
  });

  const others: MemberAction[] = ["set_access", "lock", "unlock", "reset_password"];
  const all: MemberAction[] = [...others, "change_username"];

  it("member khác: mọi action ok", () => {
    for (const a of all) expect(memberActionDecision(1, { id: 2, role: "member" }, a)).toEqual({ ok: true });
  });
  it("chính actor: chỉ change_username ok", () => {
    expect(memberActionDecision(1, { id: 1, role: "admin" }, "change_username")).toEqual({ ok: true });
    for (const a of others) expect(memberActionDecision(1, { id: 1, role: "admin" }, a)).toEqual({ ok: false, error: "cannot_target_self" });
  });
  it("admin khác: chỉ change_username ok", () => {
    expect(memberActionDecision(1, { id: 3, role: "admin" }, "change_username")).toEqual({ ok: true });
    for (const a of others) expect(memberActionDecision(1, { id: 3, role: "admin" }, a)).toEqual({ ok: false, error: "target_is_admin" });
  });
  it("loginLockDecision", () => {
    expect(loginLockDecision({ lockedAt: null })).toEqual({ ok: true });
    expect(loginLockDecision({ lockedAt: "x" })).toEqual({ ok: false, error: "account_locked" });
  });
});
