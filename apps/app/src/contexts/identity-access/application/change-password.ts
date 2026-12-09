import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { checkPasswordPolicy, normalizePassword, type PasswordPolicyError } from "../domain/password-policy.ts";
import type { CurrentUser } from "./current-user.ts";
import { issueSession } from "./issue-session.ts";
import { LoginThrottle } from "./login-throttle.ts";
import type { PasswordHasher } from "./password-hasher.port.ts";
import type { SessionRepository } from "./session-repository.port.ts";
import type { SessionTokens } from "./session-tokens.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

export type ChangePasswordResult =
  | { readonly ok: true; readonly sessionToken: string; readonly revoked: number; /** Đổi khi đang bị buộc đổi (060). */ readonly forced: boolean }
  | { readonly ok: false; readonly error: "wrong_current_password" | "password_unchanged" | PasswordPolicyError }
  | { readonly ok: false; readonly error: "too_many_attempts"; readonly retryAfterSec: number };

export interface ChangePasswordDeps {
  readonly accounts: UserAccountRepository;
  readonly sessions: SessionRepository;
  readonly hasher: PasswordHasher;
  readonly tokens: SessionTokens;
  readonly throttle: LoginThrottle;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

/**
 * Tự đổi mật khẩu (029, D-8). Sai mật khẩu hiện tại tính vào `LoginThrottle` (khoá = username của phiên + địa chỉ).
 * Thành công thu hồi mọi phiên của tài khoản (kể cả hiện tại) rồi cấp phiên mới cho request này.
 */
export class ChangePassword {
  constructor(private readonly deps: ChangePasswordDeps) {}

  async change(user: CurrentUser, currentPassword: string, newPassword: string, clientAddress: string): Promise<ChangePasswordResult> {
    const { accounts, sessions, hasher, throttle, unitOfWork, clock } = this.deps;
    const key = LoginThrottle.keyOf(user.username.toLowerCase(), clientAddress);
    const decision = throttle.reserve(key);
    if (decision.blocked) return { ok: false, error: "too_many_attempts", retryAfterSec: decision.retryAfterSec };

    const account = accounts.findById(user.userId);
    const current = normalizePassword(currentPassword);
    if (!account || !(await hasher.verify(current, account.passwordHash))) {
      return { ok: false, error: "wrong_current_password" };
    }
    throttle.release(key);
    const policy = checkPasswordPolicy(newPassword, account.username);
    if (!policy.ok) return policy;
    if (policy.password === current) return { ok: false, error: "password_unchanged" };

    const passwordHash = await hasher.hash(policy.password);
    throttle.clear(key);
    return unitOfWork.run((): ChangePasswordResult => {
      const now = clock.now().toISOString();
      accounts.changePassword(account.id, passwordHash, now);
      const revoked = sessions.deleteAllOfUser(account.id);
      sessions.deleteExpired(now);
      const sessionToken = issueSession(this.deps, account.id);
      return { ok: true, sessionToken, revoked, forced: account.mustChangePassword };
    });
  }
}
