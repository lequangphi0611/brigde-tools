import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { effectiveGitHubLogin, gitHubLoginKeyOf, githubLoginStatus, type GitHubLoginCheckResult } from "../domain/github-login.ts";
import type { UserId } from "../domain/session.ts";

interface Row {
  id: number;
  username: string;
  github_login: string | null;
  login_key: string;
  result: GitHubLoginCheckResult;
}

/**
 * Truy vấn đọc (105, D-3): tài khoản có trạng thái GitHub login `matched` (104: kết quả đã lưu có `login_key` = khoá login hiệu lực
 * hiện tại, bất kể tuổi) với khoá thuộc tập cho trước. Đồng bộ, không gọi GitHub. Tài khoản bị khoá vẫn tính (105 Câu hỏi 6).
 */
export class SqliteMatchedGitHubLogins {
  constructor(private readonly db: Database) {}

  /** `loginKeys`: khoá chữ thường. Trả id tài khoản theo thứ tự tăng, không trùng. */
  matchedUserIdsOf(loginKeys: readonly string[]): UserId[] {
    const keys = [...new Set(loginKeys)];
    if (keys.length === 0) return [];
    const rows = this.db.raw
      .prepare(
        "SELECT u.id, u.username, u.github_login, c.login_key, c.result FROM user_account u JOIN github_login_check c ON c.user_id = u.id " +
          `WHERE c.result = 'matched' AND c.login_key IN (${keys.map(() => "?").join(", ")}) ORDER BY u.id`,
      )
      .all(...keys) as unknown as Row[];
    return rows
      .filter((r) => githubLoginStatus({ username: r.username, githubLogin: r.github_login }, { userId: r.id, loginKey: r.login_key, result: r.result, githubLogin: null, reason: null, checkedAt: "" }) === "matched")
      .map((r) => r.id);
  }

  /** 230: tài khoản có khoá login hiệu lực thuộc tập, trừ khi GitHub đã trả lời là không có login đó (`unchecked` và chưa tra vẫn tính). */
  possibleUserIdsOf(loginKeys: readonly string[]): UserId[] {
    const keys = new Set(loginKeys);
    const rows = this.db.raw
      .prepare("SELECT u.id, u.username, u.github_login, c.login_key, c.result FROM user_account u LEFT JOIN github_login_check c ON c.user_id = u.id ORDER BY u.id")
      .all() as unknown as Array<Pick<Row, "id" | "username" | "github_login"> & { login_key: string | null; result: GitHubLoginCheckResult | null }>;
    return rows
      .filter((r) => {
        const key = gitHubLoginKeyOf(effectiveGitHubLogin({ username: r.username, githubLogin: r.github_login }));
        return keys.has(key) && !(r.result === "not_found" && r.login_key === key);
      })
      .map((r) => r.id);
  }
}
