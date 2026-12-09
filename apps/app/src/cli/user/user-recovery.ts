import { ListAccounts } from "../../contexts/identity-access/application/list-accounts.ts";
import type { PasswordHasher } from "../../contexts/identity-access/application/password-hasher.port.ts";
import { ResetPassword } from "../../contexts/identity-access/application/reset-password.ts";
import type { TemporaryPasswords } from "../../contexts/identity-access/application/temporary-passwords.port.ts";
import { SqliteSessionRepository } from "../../contexts/identity-access/infrastructure/sqlite-session-repository.ts";
import { SqliteUserAccountRepository } from "../../contexts/identity-access/infrastructure/sqlite-user-account-repository.ts";
import type { Database } from "../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { Clock } from "../../shared/ports/clock.port.ts";
import type { UserRecovery } from "./run-user.ts";

/** Lắp use case khôi phục trên DB đã mở; `close` đóng DB. Test truyền hasher rẻ và mật khẩu tạm giả. */
export function buildUserRecovery(db: Database, deps: { hasher: PasswordHasher; temporaryPasswords: TemporaryPasswords; clock: Clock }): UserRecovery {
  const accounts = new SqliteUserAccountRepository(db);
  const sessions = new SqliteSessionRepository(db);
  return {
    listAccounts: new ListAccounts({ accounts, sessions, clock: deps.clock }),
    resetPassword: new ResetPassword({ accounts, sessions, hasher: deps.hasher, temporaryPasswords: deps.temporaryPasswords, unitOfWork: new SqliteUnitOfWork(db), clock: deps.clock }),
    close: () => db.close(),
  };
}
