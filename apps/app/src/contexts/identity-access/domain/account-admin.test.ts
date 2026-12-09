import { describe, expect, it } from "vitest";
import { accountStatusOf, lastAdminDecision, loginLockDecision, memberActionDecision, type MemberAction } from "./account-admin.ts";
import type { Role } from "./session.ts";

const acct = (id: number, role: Role, lockedAt: string | null = null) => ({ id, role, lockedAt });

describe("033/062 AC-1 trạng thái tài khoản và quyết định thao tác", () => {
  it("accountStatusOf: locked ưu tiên", () => {
    expect(accountStatusOf({ lockedAt: "x", mustChangePassword: true })).toBe("locked");
    expect(accountStatusOf({ lockedAt: "x", mustChangePassword: false })).toBe("locked");
    expect(accountStatusOf({ lockedAt: null, mustChangePassword: true })).toBe("password_change_required");
    expect(accountStatusOf({ lockedAt: null, mustChangePassword: false })).toBe("active");
  });

  const others: MemberAction[] = ["set_access", "lock", "unlock", "reset_password", "promote", "demote"];
  const all: MemberAction[] = [...others, "change_username"];
  const admin = acct(1, "admin");

  it("người thao tác là member hoặc đã khoá: mọi action (kể cả change_username) → actor_not_admin", () => {
    for (const actor of [acct(1, "member"), acct(1, "admin", "x"), acct(1, "member", "x")]) {
      for (const a of all) expect(memberActionDecision(actor, acct(2, "member"), a)).toEqual({ ok: false, error: "actor_not_admin" });
      expect(memberActionDecision(actor, acct(1, "admin"), "change_username")).toEqual({ ok: false, error: "actor_not_admin" });
    }
  });
  it("chính actor: chỉ change_username ok", () => {
    expect(memberActionDecision(admin, acct(1, "admin"), "change_username")).toEqual({ ok: true });
    for (const a of others) expect(memberActionDecision(admin, acct(1, "admin"), a)).toEqual({ ok: false, error: "cannot_target_self" });
  });
  it("admin khác: set_access → target_is_admin, còn lại ok", () => {
    expect(memberActionDecision(admin, acct(3, "admin"), "set_access")).toEqual({ ok: false, error: "target_is_admin" });
    for (const a of all.filter((x) => x !== "set_access")) expect(memberActionDecision(admin, acct(3, "admin"), a)).toEqual({ ok: true });
  });
  it("member: mọi action ok", () => {
    for (const a of all) expect(memberActionDecision(admin, acct(2, "member"), a)).toEqual({ ok: true });
  });
  it("loginLockDecision", () => {
    expect(loginLockDecision({ lockedAt: null })).toEqual({ ok: true });
    expect(loginLockDecision({ lockedAt: "x" })).toEqual({ ok: false, error: "account_locked" });
  });
});

describe("062 AC-2 luật admin cuối chưa khoá", () => {
  const last = { ok: false, error: "last_admin" } as const;
  it("admin chưa khoá: lock/demote khi đếm <= 1 → last_admin", () => {
    for (const a of ["lock", "demote"] as const) {
      expect(lastAdminDecision(acct(1, "admin"), a, 1)).toEqual(last);
      expect(lastAdminDecision(acct(1, "admin"), a, 0)).toEqual(last);
      expect(lastAdminDecision(acct(1, "admin"), a, 2)).toEqual({ ok: true });
      expect(lastAdminDecision(acct(1, "admin", "x"), a, 1)).toEqual({ ok: true });
    }
  });
  it("action khác và member luôn ok", () => {
    for (const a of ["unlock", "reset_password", "change_username", "promote"] as const) expect(lastAdminDecision(acct(1, "admin"), a, 1)).toEqual({ ok: true });
    expect(lastAdminDecision(acct(1, "member"), "lock", 1)).toEqual({ ok: true });
  });
  it("admin chờ đổi mật khẩu mà chưa khoá vẫn được tính (đối tượng chỉ xét role/lockedAt)", () => {
    expect(lastAdminDecision({ role: "admin", lockedAt: null }, "lock", 1)).toEqual(last);
  });
});
