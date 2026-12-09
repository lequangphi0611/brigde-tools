import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { lastAdminDecision, memberActionDecision } from "../domain/account-admin.ts";
import type { UserId } from "../domain/session.ts";
import type { SessionRepository } from "./session-repository.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

export type MemberAdminError = "member_not_found" | "cannot_target_self" | "target_is_admin" | "actor_not_admin" | "last_admin";

export type LockAccountResult = { readonly ok: true; readonly changed: boolean; readonly revoked: number } | { readonly ok: false; readonly error: MemberAdminError };
export type UnlockAccountResult = { readonly ok: true; readonly changed: boolean } | { readonly ok: false; readonly error: MemberAdminError };

export interface LockAccountDeps {
  readonly accounts: UserAccountRepository;
  readonly sessions: SessionRepository;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

/**
 * Khoá tài khoản (033, D-3; 062: kiểm người thao tác và luật admin cuối): ghi `lockedAt` và thu hồi mọi phiên trong một `UnitOfWork`. Idempotent: đã khoá
 * thì không ghi gì. Không event. Người gọi log `[auth]` khi `changed`.
 */
export class LockAccount {
  constructor(private readonly deps: LockAccountDeps) {}

  lock(actor: UserId, userId: UserId): LockAccountResult {
    const { accounts, sessions, unitOfWork, clock } = this.deps;
    return unitOfWork.run((): LockAccountResult => {
      const actorAccount = accounts.findById(actor);
      if (!actorAccount) return { ok: false, error: "actor_not_admin" };
      const target = accounts.findById(userId);
      if (!target) return { ok: false, error: "member_not_found" };
      const decision = memberActionDecision(actorAccount, target, "lock");
      if (!decision.ok) return decision;
      if (target.lockedAt !== null) return { ok: true, changed: false, revoked: 0 };
      const lastAdmin = lastAdminDecision(target, "lock", accounts.countUnlockedAdmins());
      if (!lastAdmin.ok) return lastAdmin;
      const now = clock.now().toISOString();
      accounts.lock(userId, now);
      sessions.deleteExpired(now); // trước, để `revoked` chỉ đếm phiên còn hạn
      const revoked = sessions.deleteAllOfUser(userId);
      return { ok: true, changed: true, revoked };
    });
  }
}

/** Mở khoá (033, D-3): không cấp phiên, không đổi mật khẩu, cờ buộc đổi hay quyền. Idempotent. */
export class UnlockAccount {
  constructor(private readonly deps: Pick<LockAccountDeps, "accounts" | "unitOfWork">) {}

  unlock(actor: UserId, userId: UserId): UnlockAccountResult {
    const { accounts, unitOfWork } = this.deps;
    return unitOfWork.run((): UnlockAccountResult => {
      const actorAccount = accounts.findById(actor);
      if (!actorAccount) return { ok: false, error: "actor_not_admin" };
      const target = accounts.findById(userId);
      if (!target) return { ok: false, error: "member_not_found" };
      const decision = memberActionDecision(actorAccount, target, "unlock");
      if (!decision.ok) return decision;
      if (target.lockedAt === null) return { ok: true, changed: false };
      accounts.unlock(userId);
      return { ok: true, changed: true };
    });
  }
}
