import type { Role, UserAccount, UserId } from "./session.ts";

/** Trạng thái tài khoản (033, D-1): tính từ dữ liệu, không lưu. `locked` ưu tiên. */
export type AccountStatus = "locked" | "password_change_required" | "active";

export function accountStatusOf(account: Pick<UserAccount, "lockedAt" | "mustChangePassword">): AccountStatus {
  if (account.lockedAt !== null) return "locked";
  return account.mustChangePassword ? "password_change_required" : "active";
}

export type MemberAction = "set_access" | "lock" | "unlock" | "reset_password" | "change_username" | "promote" | "demote";

export type MemberActionDecision =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: "actor_not_admin" | "cannot_target_self" | "target_is_admin" };

/**
 * Quyết định thao tác quản trị tài khoản (033, 062 D-1). `actor` là tài khoản người thao tác đọc trong giao dịch:
 * phải là admin chưa khoá. Sửa username luôn được; thao tác khác không lên chính mình; chỉ `set_access` bị từ chối lên admin.
 */
export function memberActionDecision(
  actor: Pick<UserAccount, "id" | "role" | "lockedAt">,
  target: { readonly id: UserId; readonly role: Role },
  action: MemberAction,
): MemberActionDecision {
  if (actor.role !== "admin" || actor.lockedAt !== null) return { ok: false, error: "actor_not_admin" };
  if (action === "change_username") return { ok: true };
  if (target.id === actor.id) return { ok: false, error: "cannot_target_self" };
  if (action === "set_access" && target.role === "admin") return { ok: false, error: "target_is_admin" };
  return { ok: true };
}

/**
 * Luật admin cuối (062 D-1): không khoá/hạ admin chưa khoá cuối cùng. `unlockedAdminCount` đếm trong cùng giao dịch
 * (admin chưa khoá = `role = admin` và `lockedAt = null`, kể cả đang chờ đổi mật khẩu).
 */
export function lastAdminDecision(
  target: Pick<UserAccount, "role" | "lockedAt">,
  action: MemberAction,
  unlockedAdminCount: number,
): { readonly ok: true } | { readonly ok: false; readonly error: "last_admin" } {
  const removes = action === "lock" || action === "demote";
  if (removes && target.role === "admin" && target.lockedAt === null && unlockedAdminCount <= 1) return { ok: false, error: "last_admin" };
  return { ok: true };
}

/** Đăng nhập đúng mật khẩu nhưng tài khoản đã khoá → `account_locked` (chỉ xét sau khi mật khẩu đúng). */
export function loginLockDecision(account: Pick<UserAccount, "lockedAt">): { readonly ok: true } | { readonly ok: false; readonly error: "account_locked" } {
  return account.lockedAt === null ? { ok: true } : { ok: false, error: "account_locked" };
}
