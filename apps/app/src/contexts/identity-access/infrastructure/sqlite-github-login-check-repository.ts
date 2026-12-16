import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import type { GitHubLoginCheckRepository } from "../application/github-login-check-repository.port.ts";
import type { GitHubLoginCheck, GitHubLoginCheckResult } from "../domain/github-login.ts";
import type { UserId } from "../domain/session.ts";

interface Row {
  user_id: number;
  login_key: string;
  result: GitHubLoginCheckResult;
  github_login: string | null;
  reason: string | null;
  checked_at: string;
}

/** Kết quả tra GitHub login (104, migration 0031). */
export class SqliteGitHubLoginCheckRepository implements GitHubLoginCheckRepository {
  constructor(private readonly db: Database) {}

  find(userId: UserId): GitHubLoginCheck | null {
    const r = this.db.raw.prepare("SELECT * FROM github_login_check WHERE user_id = ?").get(userId) as Row | undefined;
    return r ? { userId: r.user_id, loginKey: r.login_key, result: r.result, githubLogin: r.github_login, reason: r.reason, checkedAt: r.checked_at } : null;
  }

  save(check: GitHubLoginCheck): void {
    this.db.raw
      .prepare(
        "INSERT INTO github_login_check (user_id, login_key, result, github_login, reason, checked_at) VALUES (?, ?, ?, ?, ?, ?) " +
          "ON CONFLICT (user_id) DO UPDATE SET login_key = excluded.login_key, result = excluded.result, github_login = excluded.github_login, reason = excluded.reason, checked_at = excluded.checked_at",
      )
      .run(check.userId, check.loginKey, check.result, check.githubLogin, check.reason, check.checkedAt);
  }
}
