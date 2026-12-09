import type { Role, UserAccount, UserId } from "./session.ts";

/** Trạng thái tài khoản (033, D-1): tính từ dữ liệu, không lưu. `locked` ưu tiên. */
export type AccountStatus = "locked" | "password_change_required" | "active";

export function accountStatusOf(account: Pick<UserAccount, "lockedAt" | "mustChangePassword">): AccountStatus {
  if (account.lockedAt !== null) return "locked";
  return account.mustChangePassword ? "password_change_required" : "active";
}

export type MemberAction = "set_access" | "lock" | "unlock" | "reset_password" | "change_username";

export type MemberActionDecision = { readonly ok: true } | { readonly ok: false; readonly error: "cannot_target_self" | "target_is_admin" };

/**
 * Quyết định thao tác quản trị tài khoản (033, D-1). Sửa username luôn được; thao tác khác không lên chính mình
 * và không lên admin (062 nới luật này).
 */
export function memberActionDecision(actorId: UserId, target: { readonly id: UserId; readonly role: Role }, action: MemberAction): MemberActionDecision {
  if (action === "change_username") return { ok: true };
  if (target.id === actorId) return { ok: false, error: "cannot_target_self" };
  if (target.role === "admin") return { ok: false, error: "target_is_admin" };
  return { ok: true };
}

/** Đăng nhập đúng mật khẩu nhưng tài khoản đã khoá → `account_locked` (chỉ xét sau khi mật khẩu đúng). */
export function loginLockDecision(account: Pick<UserAccount, "lockedAt">): { readonly ok: true } | { readonly ok: false; readonly error: "account_locked" } {
  return account.lockedAt === null ? { ok: true } : { ok: false, error: "account_locked" };
}
