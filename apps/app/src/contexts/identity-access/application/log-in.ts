import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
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
  | { readonly ok: true; readonly userId: number; readonly user: UserView; readonly sessionToken: string }
  | { readonly ok: false; readonly error: "invalid_credentials" | "setup_required" }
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
  private dummyHash: Promise<string> | null = null;

  constructor(private readonly deps: LogInDeps) {}

  async logIn(usernameTyped: string, password: string, clientAddress: string): Promise<LogInResult> {
    const { accounts, hasher, throttle, unitOfWork, clock, sessions } = this.deps;
    if (accounts.count() === 0) return { ok: false, error: "setup_required" };
    const usernameKey = usernameKeyOf(usernameTyped);
    const key = LoginThrottle.keyOf(usernameKey, clientAddress);
    const decision = throttle.check(key);
    if (decision.blocked) return { ok: false, error: "too_many_attempts", retryAfterSec: decision.retryAfterSec };

    const account = accounts.findByUsernameKey(usernameKey);
    const normalized = normalizePassword(password);
    const matches = await hasher.verify(normalized, account ? account.passwordHash : await this.dummy());
    if (!account || !matches) {
      throttle.recordFailure(key);
      return { ok: false, error: "invalid_credentials" };
    }
    throttle.clear(key);
    return unitOfWork.run((): LogInResult => {
      const now = clock.now().toISOString();
      accounts.recordLogin(account.id, now);
      sessions.deleteExpired(now);
      const sessionToken = issueSession(this.deps, account.id);
      return { ok: true, userId: account.id, user: { username: account.username, role: account.role }, sessionToken };
    });
  }

  private dummy(): Promise<string> {
    this.dummyHash ??= this.deps.hasher.hash("bridge-tools-dummy-password");
    return this.dummyHash;
  }
}
