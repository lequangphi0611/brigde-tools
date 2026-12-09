import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import type { UserId } from "../domain/session.ts";
import { checkToolGrants, type CheckGrantsError, type GrantableTool, type ToolGrantInput } from "../domain/tool-access.ts";
import type { UserAccessRepository } from "./user-access-repository.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

export type SetUserAccessResult = { readonly ok: true } | { readonly ok: false; readonly error: "user_not_found" | "admin_has_full_access" | CheckGrantsError };

export interface SetUserAccessDeps {
  readonly accounts: UserAccountRepository;
  readonly access: UserAccessRepository;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  /** Danh mục tool cấp được, do nền tảng khai (Identity không import tool). */
  readonly catalog: readonly GrantableTool[];
}

/**
 * Đặt quyền truy cập tool và project của một member (030, D-7): thay toàn bộ quyền (không cộng dồn) trong một
 * `UnitOfWork`. Admin có mọi quyền ngầm định nên không nhận hàng quyền. Không event, không log (người gọi log `[auth]`).
 */
export class SetUserAccess {
  constructor(private readonly deps: SetUserAccessDeps) {}

  set(userId: UserId, grants: readonly ToolGrantInput[]): SetUserAccessResult {
    const { accounts, access, unitOfWork, clock, catalog } = this.deps;
    return unitOfWork.run((): SetUserAccessResult => {
      const account = accounts.findById(userId);
      if (!account) return { ok: false, error: "user_not_found" };
      if (account.role === "admin") return { ok: false, error: "admin_has_full_access" };
      const checked = checkToolGrants(grants, catalog);
      if (!checked.ok) return checked;
      access.replaceGrants(userId, checked.grants, clock.now().toISOString());
      return { ok: true };
    });
  }
}
