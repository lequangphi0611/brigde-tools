import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import type { NewUserAccount, UserAccountRepository } from "../application/user-account-repository.port.ts";
import type { Role, UserAccount, UserId } from "../domain/session.ts";

interface Row {
  id: number;
  username: string;
  username_key: string;
  role: Role;
  password_hash: string;
  created_at: string;
  password_changed_at: string;
  last_login_at: string | null;
  must_change_password: number;
  locked_at: string | null;
  github_login?: string | null;
}

const toAccount = (r: Row): UserAccount => ({
  id: r.id,
  username: r.username,
  usernameKey: r.username_key,
  role: r.role,
  passwordHash: r.password_hash,
  createdAt: r.created_at,
  passwordChangedAt: r.password_changed_at,
  lastLoginAt: r.last_login_at,
  mustChangePassword: r.must_change_password === 1,
  // DB cũ (CLI chấp nhận user_version 16-17) chưa có cột `locked_at` → undefined.
  lockedAt: r.locked_at ?? null,
  // DB cũ (CLI chấp nhận user_version trước 31) chưa có cột `github_login` → undefined.
  githubLogin: r.github_login ?? null,
});

export class SqliteUserAccountRepository implements UserAccountRepository {
  constructor(private readonly db: Database) {}

  count(): number {
    return (this.db.raw.prepare("SELECT count(*) AS n FROM user_account").get() as { n: number }).n;
  }

  add(account: NewUserAccount): UserAccount {
    const result = this.db.raw
      .prepare("INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, NULL)")
      .run(account.username, account.usernameKey, account.role, account.passwordHash, account.createdAt, account.createdAt);
    return {
      id: Number(result.lastInsertRowid),
      username: account.username,
      usernameKey: account.usernameKey,
      role: account.role,
      passwordHash: account.passwordHash,
      createdAt: account.createdAt,
      passwordChangedAt: account.createdAt,
      lastLoginAt: null,
      mustChangePassword: false,
      lockedAt: null,
      githubLogin: null,
    };
  }

  findByUsernameKey(usernameKey: string): UserAccount | null {
    const row = this.db.raw.prepare("SELECT * FROM user_account WHERE username_key = ?").get(usernameKey) as Row | undefined;
    return row ? toAccount(row) : null;
  }

  findById(id: UserId): UserAccount | null {
    const row = this.db.raw.prepare("SELECT * FROM user_account WHERE id = ?").get(id) as Row | undefined;
    return row ? toAccount(row) : null;
  }

  recordLogin(id: UserId, at: string): void {
    this.db.raw.prepare("UPDATE user_account SET last_login_at = ? WHERE id = ?").run(at, id);
  }

  changePassword(id: UserId, passwordHash: string, at: string): void {
    this.db.raw.prepare("UPDATE user_account SET password_hash = ?, password_changed_at = ?, must_change_password = 0 WHERE id = ?").run(passwordHash, at, id);
  }

  resetPassword(id: UserId, passwordHash: string, at: string): void {
    this.db.raw.prepare("UPDATE user_account SET password_hash = ?, password_changed_at = ?, must_change_password = 1 WHERE id = ?").run(passwordHash, at, id);
  }

  lock(id: UserId, at: string): void {
    this.db.raw.prepare("UPDATE user_account SET locked_at = ? WHERE id = ?").run(at, id);
  }

  unlock(id: UserId): void {
    this.db.raw.prepare("UPDATE user_account SET locked_at = NULL WHERE id = ?").run(id);
  }

  changeUsername(id: UserId, username: string, usernameKey: string): void {
    this.db.raw.prepare("UPDATE user_account SET username = ?, username_key = ? WHERE id = ?").run(username, usernameKey, id);
  }

  setGitHubLogin(id: UserId, githubLogin: string | null): void {
    this.db.raw.prepare("UPDATE user_account SET github_login = ? WHERE id = ?").run(githubLogin, id);
  }

  changeRole(id: UserId, role: Role): void {
    this.db.raw.prepare("UPDATE user_account SET role = ? WHERE id = ?").run(role, id);
  }

  countUnlockedAdmins(): number {
    return (this.db.raw.prepare("SELECT count(*) AS n FROM user_account WHERE role = 'admin' AND locked_at IS NULL").get() as { n: number }).n;
  }

  list(): UserAccount[] {
    return (this.db.raw.prepare("SELECT * FROM user_account ORDER BY id").all() as unknown as Row[]).map(toAccount);
  }
}
