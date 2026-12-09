import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { memberActionDecision } from "../domain/account-admin.ts";
import type { UserId } from "../domain/session.ts";
import { checkToolGrants, type CheckGrantsError, type GrantableTool, type ToolGrant, type ToolGrantInput } from "../domain/tool-access.ts";
import type { MemberAdminError } from "./lock-account.ts";
import type { UserAccessRepository } from "./user-access-repository.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

export type SetMemberAccessResult = { readonly ok: true; readonly grants: readonly ToolGrant[] } | { readonly ok: false; readonly error: MemberAdminError | CheckGrantsError };

export interface SetMemberAccessDeps {
  readonly accounts: UserAccountRepository;
  readonly access: UserAccessRepository;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly catalog: readonly GrantableTool[];
}

/**
 * Sửa quyền member từ màn Thành viên (033, D-3): thay toàn bộ quyền (ghi sau thắng), `tools: []` hợp lệ. Không kiểm project
 * tồn tại (030 Câu hỏi 4). Không thu hồi phiên (quyền đọc lại mỗi request). Không gọi `SetUserAccess` vì `UnitOfWork` không lồng.
 */
export class SetMemberAccess {
  constructor(private readonly deps: SetMemberAccessDeps) {}

  set(actor: UserId, userId: UserId, grants: readonly ToolGrantInput[]): SetMemberAccessResult {
    const { accounts, access, unitOfWork, clock, catalog } = this.deps;
    return unitOfWork.run((): SetMemberAccessResult => {
      const actorAccount = accounts.findById(actor);
      if (!actorAccount) return { ok: false, error: "actor_not_admin" };
      const target = accounts.findById(userId);
      if (!target) return { ok: false, error: "member_not_found" };
      const decision = memberActionDecision(actorAccount, target, "set_access");
      if (!decision.ok) return decision;
      const checked = checkToolGrants(grants, catalog);
      if (!checked.ok) return checked;
      access.replaceGrants(userId, checked.grants, clock.now().toISOString());
      return { ok: true, grants: checked.grants };
    });
  }
}
