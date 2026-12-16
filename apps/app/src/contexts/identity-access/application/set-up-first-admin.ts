import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { DomainEventPublisher } from "../../../shared/ports/domain-event-publisher.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { checkPasswordPolicy, type PasswordPolicyError } from "../domain/password-policy.ts";
import { viewerIdOf } from "../domain/session.ts";
import { parseUsername } from "../domain/username.ts";
import type { UserView } from "./current-user.ts";
import { issueSession } from "./issue-session.ts";
import type { PasswordHasher } from "./password-hasher.port.ts";
import type { SessionRepository } from "./session-repository.port.ts";
import type { SessionTokens } from "./session-tokens.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

export type SetUpFirstAdminResult =
  | { readonly ok: true; readonly userId: number; readonly user: UserView; readonly sessionToken: string }
  | { readonly ok: false; readonly error: "already_set_up" | "invalid_username" | PasswordPolicyError };

export interface SetUpFirstAdminDeps {
  readonly accounts: UserAccountRepository;
  readonly sessions: SessionRepository;
  readonly hasher: PasswordHasher;
  readonly tokens: SessionTokens;
  readonly unitOfWork: UnitOfWork;
  readonly events: DomainEventPublisher;
  readonly clock: Clock;
}

/**
 * Thiết lập admin lần đầu (029, D-6). Băm NGOÀI transaction; trong một `UnitOfWork`: đếm tài khoản,
 * thêm admin, tạo phiên, phát `FirstAdminCreated` và `AccountCreated` (103). Kiểm "máy server" là việc của tầng HTTP.
 */
export class SetUpFirstAdmin {
  constructor(private readonly deps: SetUpFirstAdminDeps) {}

  async setUp(usernameInput: string, passwordInput: string): Promise<SetUpFirstAdminResult> {
    const username = parseUsername(usernameInput);
    if (!username.ok) return username;
    const policy = checkPasswordPolicy(passwordInput, username.username);
    if (!policy.ok) return policy;
    const { accounts, hasher, unitOfWork, events, clock } = this.deps;
    const passwordHash = await hasher.hash(policy.password);
    return unitOfWork.run((): SetUpFirstAdminResult => {
      if (accounts.count() > 0) return { ok: false, error: "already_set_up" };
      const now = clock.now().toISOString();
      const account = accounts.add({ username: username.username, usernameKey: username.usernameKey, role: "admin", passwordHash, createdAt: now });
      const sessionToken = issueSession(this.deps, account.id);
      const viewerId = viewerIdOf(account.id);
      events.publish([
        { type: "FirstAdminCreated", userId: account.id, viewerId, occurredAt: now },
        { type: "AccountCreated", userId: account.id, viewerId, role: "admin", occurredAt: now },
      ]);
      return { ok: true, userId: account.id, user: { username: account.username, role: account.role }, sessionToken };
    });
  }
}
