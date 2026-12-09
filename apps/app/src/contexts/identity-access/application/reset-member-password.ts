import { memberActionDecision } from "../domain/account-admin.ts";
import type { UserId } from "../domain/session.ts";
import type { MemberAdminError } from "./lock-account.ts";
import type { ResetPassword } from "./reset-password.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

export type ResetMemberPasswordResult =
  | { readonly ok: true; readonly temporaryPassword: string; readonly revoked: number }
  | { readonly ok: false; readonly error: MemberAdminError };

/**
 * Đặt lại mật khẩu member từ màn Thành viên (033, D-3): kiểm luật thao tác TRƯỚC (ngoài giao dịch, khỏi băm vô ích),
 * rồi dùng lõi `ResetPassword.resetById` (060). Tài khoản đã khoá vẫn đặt lại được và vẫn khoá. Mật khẩu tạm không vào log.
 */
export class ResetMemberPassword {
  constructor(private readonly deps: { accounts: UserAccountRepository; resetPassword: ResetPassword }) {}

  // Kiểm sớm ngoài giao dịch (khỏi băm vô ích), rồi kiểm lại người thao tác + đích trong giao dịch qua guard (062).
  async reset(actor: UserId, userId: UserId): Promise<ResetMemberPasswordResult> {
    const actorAccount = this.deps.accounts.findById(actor);
    if (!actorAccount) return { ok: false, error: "actor_not_admin" };
    const target = this.deps.accounts.findById(userId);
    if (!target) return { ok: false, error: "member_not_found" };
    const decision = memberActionDecision(actorAccount, target, "reset_password");
    if (!decision.ok) return decision;
    const { accounts } = this.deps;
    const result = await this.deps.resetPassword.resetById(userId, {
      guard: (account) => {
        const current = accounts.findById(actor);
        if (!current) return { ok: false, error: "actor_not_admin" };
        return memberActionDecision(current, account, "reset_password");
      },
    });
    if (!result.ok) return { ok: false, error: result.error === "user_not_found" ? "member_not_found" : result.error };
    return { ok: true, temporaryPassword: result.temporaryPassword, revoked: result.revoked };
  }
}
