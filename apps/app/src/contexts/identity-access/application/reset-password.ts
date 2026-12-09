import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { checkPasswordPolicy } from "../domain/password-policy.ts";
import type { Role, UserAccount, UserId } from "../domain/session.ts";
import { parseUsername } from "../domain/username.ts";
import type { MemberAdminError } from "./lock-account.ts";
import type { PasswordHasher } from "./password-hasher.port.ts";
import type { SessionRepository } from "./session-repository.port.ts";
import type { TemporaryPasswords } from "./temporary-passwords.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

export type ResetPasswordResult =
  | { readonly ok: true; readonly userId: UserId; readonly username: string; readonly role: Role; readonly temporaryPassword: string; readonly revoked: number }
  | { readonly ok: false; readonly error: "user_not_found" };

/** Guard (062): chạy trong `UnitOfWork` trước khi ghi; trả lỗi thì không ghi gì. */
export type ResetGuard = (account: UserAccount) => { readonly ok: true } | { readonly ok: false; readonly error: MemberAdminError };
export type ResetByIdResult = ResetPasswordResult | { readonly ok: false; readonly error: MemberAdminError };

export interface ResetPasswordDeps {
  readonly accounts: UserAccountRepository;
  readonly sessions: SessionRepository;
  readonly hasher: PasswordHasher;
  readonly temporaryPasswords: TemporaryPasswords;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

const MAX_GENERATE_ATTEMPTS = 3;

/**
 * Đặt lại mật khẩu (060, D-3): sinh mật khẩu tạm, băm NGOÀI transaction; trong một `UnitOfWork`: ghi hash,
 * bật `mustChangePassword`, thu hồi mọi phiên. Không đụng `LoginThrottle`, vai trò, quyền, project đang xem.
 */
export class ResetPassword {
  constructor(private readonly deps: ResetPasswordDeps) {}

  async reset(usernameTyped: string): Promise<ResetPasswordResult> {
    const { accounts } = this.deps;
    const parsed = parseUsername(usernameTyped);
    if (!parsed.ok) return { ok: false, error: "user_not_found" };
    const found = accounts.findByUsernameKey(parsed.usernameKey);
    if (!found) return { ok: false, error: "user_not_found" };
    return this.resetFound(found);
  }

  /** Đặt lại theo `userId` (033, D-3): cùng lõi với `reset(username)`, không nhắm nhầm khi username vừa đổi. */
  async resetById(userId: UserId, options: { readonly guard?: ResetGuard } = {}): Promise<ResetByIdResult> {
    const found = this.deps.accounts.findById(userId);
    if (!found) return { ok: false, error: "user_not_found" };
    return this.resetFound(found, options.guard);
  }

  private resetFound(found: { readonly id: UserId; readonly username: string }): Promise<ResetPasswordResult>;
  private resetFound(found: { readonly id: UserId; readonly username: string }, guard?: ResetGuard): Promise<ResetByIdResult>;
  private async resetFound(found: { readonly id: UserId; readonly username: string }, guard?: ResetGuard): Promise<ResetByIdResult> {
    const { accounts, sessions, hasher, temporaryPasswords, unitOfWork, clock } = this.deps;
    let temporaryPassword: string | null = null;
    for (let i = 0; i < MAX_GENERATE_ATTEMPTS && temporaryPassword === null; i++) {
      const policy = checkPasswordPolicy(temporaryPasswords.generate(), found.username);
      if (policy.ok) temporaryPassword = policy.password;
    }
    if (temporaryPassword === null) throw new Error("Không sinh được mật khẩu tạm hợp lệ");
    const passwordHash = await hasher.hash(temporaryPassword);

    return unitOfWork.run((): ResetByIdResult => {
      const account = accounts.findById(found.id);
      if (!account) return { ok: false, error: "user_not_found" };
      if (guard) {
        const verdict = guard(account);
        if (!verdict.ok) return verdict;
      }
      const now = clock.now().toISOString();
      accounts.resetPassword(account.id, passwordHash, now);
      sessions.deleteExpired(now); // trước, để `revoked` chỉ đếm phiên còn hạn
      const revoked = sessions.deleteAllOfUser(account.id);
      return { ok: true, userId: account.id, username: account.username, role: account.role, temporaryPassword: temporaryPassword as string, revoked };
    });
  }
}
