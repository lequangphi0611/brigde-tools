import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { lastAdminDecision, memberActionDecision } from "../domain/account-admin.ts";
import type { Role, UserId } from "../domain/session.ts";
import type { MemberAdminError } from "./lock-account.ts";
import type { UserAccessRepository } from "./user-access-repository.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

export type ChangeRoleResult =
  | { readonly ok: true; readonly changed: boolean; readonly from: Role; readonly to: Role; readonly grantsRemoved: number }
  | { readonly ok: false; readonly error: Exclude<MemberAdminError, "target_is_admin"> };

export interface ChangeRoleDeps {
  readonly accounts: UserAccountRepository;
  readonly access: UserAccessRepository;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

/**
 * Nâng lên admin / hạ xuống thành viên (062, D-3), một `UnitOfWork`: đọc lại người thao tác và đích, áp luật thao tác và
 * luật admin cuối. Nâng xoá mọi hàng quyền (admin không có hàng quyền, ADR-0031); hạ không tạo quyền nào. Idempotent:
 * vai trò đích đã đúng thì không ghi. Không thu hồi phiên, không đổi khoá/mật khẩu/username. Người gọi log `ROLE_CHANGED` khi `changed`.
 */
export class ChangeRole {
  constructor(private readonly deps: ChangeRoleDeps) {}

  change(actor: UserId, userId: UserId, role: Role): ChangeRoleResult {
    const { accounts, access, unitOfWork, clock } = this.deps;
    return unitOfWork.run((): ChangeRoleResult => {
      const actorAccount = accounts.findById(actor);
      if (!actorAccount) return { ok: false, error: "actor_not_admin" };
      const target = accounts.findById(userId);
      if (!target) return { ok: false, error: "member_not_found" };
      const action = role === "admin" ? "promote" : "demote";
      const decision = memberActionDecision(actorAccount, target, action);
      if (!decision.ok) {
        if (decision.error === "target_is_admin") throw new Error("target_is_admin chỉ áp cho set_access");
        return { ok: false, error: decision.error };
      }
      if (target.role === role) return { ok: true, changed: false, from: role, to: role, grantsRemoved: 0 };
      if (role === "member") {
        const lastAdmin = lastAdminDecision(target, "demote", accounts.countUnlockedAdmins());
        if (!lastAdmin.ok) return lastAdmin;
        accounts.changeRole(userId, "member");
        return { ok: true, changed: true, from: "admin", to: "member", grantsRemoved: 0 };
      }
      const grantsRemoved = access.grantsOf(userId).length;
      accounts.changeRole(userId, "admin");
      access.replaceGrants(userId, [], clock.now().toISOString());
      return { ok: true, changed: true, from: "member", to: "admin", grantsRemoved };
    });
  }
}
