import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import type { UserId } from "../domain/session.ts";
import { memberActionDecision } from "../domain/account-admin.ts";
import { parseUsername } from "../domain/username.ts";
import type { MemberAdminError } from "./lock-account.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

export type ChangeUsernameResult =
  | { readonly ok: true; readonly changed: boolean }
  | { readonly ok: false; readonly error: "invalid_username" | "username_taken" | Extract<MemberAdminError, "member_not_found" | "actor_not_admin"> };

const isUsernameKeyConflict = (e: unknown): boolean => e instanceof Error && /UNIQUE/.test(e.message) && /username_key/.test(e.message);

/**
 * Sửa username GitHub (033, D-3), theo `userId`. Luôn được (kể cả admin, chính mình). Không thu hồi phiên, không đổi quyền,
 * mật khẩu hay project đang xem (khoá theo `user:<id>`). `username_taken` kiểm trong giao dịch; UNIQUE là lưới cuối.
 */
export class ChangeUsername {
  constructor(private readonly deps: { accounts: UserAccountRepository; unitOfWork: UnitOfWork }) {}

  change(actor: UserId, userId: UserId, usernameTyped: string): ChangeUsernameResult {
    const { accounts, unitOfWork } = this.deps;
    const parsed = parseUsername(usernameTyped);
    if (!parsed.ok) return parsed;
    try {
      return unitOfWork.run((): ChangeUsernameResult => {
        const actorAccount = accounts.findById(actor);
        if (!actorAccount) return { ok: false, error: "actor_not_admin" };
        const target = accounts.findById(userId);
        if (!target) return { ok: false, error: "member_not_found" };
        const decision = memberActionDecision(actorAccount, target, "change_username");
        if (!decision.ok) return { ok: false, error: "actor_not_admin" }; // sửa username luôn được: lỗi duy nhất có thể là actor_not_admin
        const owner = accounts.findByUsernameKey(parsed.usernameKey);
        if (owner && owner.id !== userId) return { ok: false, error: "username_taken" };
        if (target.username === parsed.username) return { ok: true, changed: false };
        accounts.changeUsername(userId, parsed.username, parsed.usernameKey);
        return { ok: true, changed: true };
      });
    } catch (e) {
      if (isUsernameKeyConflict(e)) return { ok: false, error: "username_taken" };
      throw e;
    }
  }
}
