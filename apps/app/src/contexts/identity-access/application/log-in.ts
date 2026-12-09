import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { loginLockDecision } from "../domain/account-admin.ts";
import { normalizePassword } from "../domain/password-policy.ts";
import { usernameKeyOf } from "../domain/username.ts";
import type { UserView } from "./current-user.ts";
import { issueSession } from "./issue-session.ts";
import { LoginThrottle } from "./login-throttle.ts";
import type { PasswordHasher } from "./password-hasher.port.ts";
import type { SessionRepository } from "./session-repository.port.ts";
import type { SessionTokens } from "./session-tokens.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

export type LogInResult =
  | { readonly ok: true; readonly userId: number; readonly user: UserView & { readonly mustChangePassword: boolean }; readonly sessionToken: string }
  | { readonly ok: false; readonly error: "invalid_credentials" | "setup_required" | "account_locked" }
  | { readonly ok: false; readonly error: "too_many_attempts"; readonly retryAfterSec: number };

export interface LogInDeps {
  readonly accounts: UserAccountRepository;
  readonly sessions: SessionRepository;
  readonly hasher: PasswordHasher;
  readonly tokens: SessionTokens;
  readonly throttle: LoginThrottle;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

/** Đăng nhập (029, D-7). Username không tồn tại vẫn băm/so một lần (hash giả) để thời gian không lộ username. */
export class LogIn {
  private readonly dummyHash: Promise<string>;

  constructor(private readonly deps: LogInDeps) {
    // Tính sẵn khi dựng để lần đầu gặp username không tồn tại không tốn hai lần băm.
    this.dummyHash = deps.hasher.hash("bridge-tools-dummy-password");
    this.dummyHash.catch(() => undefined);
  }

  async logIn(usernameTyped: string, password: string, clientAddress: string): Promise<LogInResult> {
    const { accounts, hasher, throttle, unitOfWork, clock, sessions } = this.deps;
    if (accounts.count() === 0) return { ok: false, error: "setup_required" };
    const usernameKey = usernameKeyOf(usernameTyped);
    const key = LoginThrottle.keyOf(usernameKey, clientAddress);
    const decision = throttle.reserve(key);
    if (decision.blocked) return { ok: false, error: "too_many_attempts", retryAfterSec: decision.retryAfterSec };

    const account = accounts.findByUsernameKey(usernameKey);
    const normalized = normalizePassword(password);
    const matches = await hasher.verify(normalized, account ? account.passwordHash : await this.dummyHash);
    if (!account || !matches) {
      return { ok: false, error: "invalid_credentials" };
    }
    throttle.clear(key);
    return unitOfWork.run((): LogInResult => {
      // Đọc lại trong giao dịch (033): khoá xảy ra giữa lúc so mật khẩu và lúc cấp phiên vẫn không được cấp phiên.
      const fresh = accounts.findById(account.id);
      if (!fresh) return { ok: false, error: "invalid_credentials" };
      // Mật khẩu đổi/đặt lại giữa lúc so và lúc cấp phiên: mật khẩu vừa so không còn hiệu lực.
      if (fresh.passwordHash !== account.passwordHash) return { ok: false, error: "invalid_credentials" };
      if (!loginLockDecision(fresh).ok) return { ok: false, error: "account_locked" };
      const now = clock.now().toISOString();
      accounts.recordLogin(account.id, now);
      sessions.deleteExpired(now);
      const sessionToken = issueSession(this.deps, account.id);
      return { ok: true, userId: account.id, user: { username: fresh.username, role: fresh.role, mustChangePassword: fresh.mustChangePassword }, sessionToken };
    });
  }
}
