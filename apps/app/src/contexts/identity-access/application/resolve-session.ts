import type { Clock } from "../../../shared/ports/clock.port.ts";
import { isSessionExpired } from "../domain/session.ts";
import type { CurrentUser } from "./current-user.ts";
import type { SessionRepository } from "./session-repository.port.ts";
import type { SessionTokens } from "./session-tokens.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

/** Tra phiên từ token cookie (029, D-4). Chỉ đọc: không ghi gì. Không có / sai / hết hạn → `null`. */
export class ResolveSession {
  constructor(private readonly deps: { sessions: SessionRepository; accounts: UserAccountRepository; tokens: SessionTokens; clock: Clock }) {}

  resolve(token: string): CurrentUser | null {
    return this.resolveHash(this.deps.tokens.hash(token));
  }

  /** Như `resolve` nhưng theo hash token (trạm đẩy 052 chỉ giữ hash, không giữ token thật để kiểm lại kết nối). */
  resolveHash(tokenHash: string): CurrentUser | null {
    const { sessions, accounts, clock } = this.deps;
    const session = sessions.findByTokenHash(tokenHash);
    if (!session || isSessionExpired(session.expiresAt, clock.now().toISOString())) return null;
    const account = accounts.findById(session.userId);
    if (!account || account.lockedAt !== null) return null;
    return { userId: account.id, username: account.username, role: account.role, sessionTokenHash: tokenHash, mustChangePassword: account.mustChangePassword };
  }
}
