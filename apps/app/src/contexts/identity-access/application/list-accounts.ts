import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { Role, UserId } from "../domain/session.ts";
import type { SessionRepository } from "./session-repository.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

export interface AccountSummary {
  readonly id: UserId;
  readonly username: string;
  readonly role: Role;
  readonly createdAt: string;
  readonly lastLoginAt: string | null;
  readonly passwordChangedAt: string;
  readonly mustChangePassword: boolean;
  readonly lockedAt: string | null;
  /** Số phiên còn hạn. */
  readonly activeSessions: number;
}

/** Liệt kê tài khoản (060, D-3) theo `id` tăng dần; không trả chuỗi băm. 033 dùng lại. */
export class ListAccounts {
  constructor(private readonly deps: { accounts: UserAccountRepository; sessions: SessionRepository; clock: Clock }) {}

  list(): AccountSummary[] {
    const { accounts, sessions, clock } = this.deps;
    const active = sessions.countActiveByUser(clock.now().toISOString());
    return accounts.list().map((a) => ({
      id: a.id,
      username: a.username,
      role: a.role,
      createdAt: a.createdAt,
      lastLoginAt: a.lastLoginAt,
      passwordChangedAt: a.passwordChangedAt,
      mustChangePassword: a.mustChangePassword,
      lockedAt: a.lockedAt,
      activeSessions: active.get(a.id) ?? 0,
    }));
  }
}
