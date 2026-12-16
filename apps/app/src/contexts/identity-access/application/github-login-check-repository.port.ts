import type { GitHubLoginCheck } from "../domain/github-login.ts";
import type { UserId } from "../domain/session.ts";

/** Port: kết quả tra GitHub login (104, bảng `github_login_check`). Đồng bộ (node:sqlite). Ghi gọi trong `UnitOfWork.run`. */
export interface GitHubLoginCheckRepository {
  /** Kết quả đã lưu của tài khoản; `null` khi chưa tra lần nào. Không lọc theo khoá (domain quyết hiệu lực). */
  find(userId: UserId): GitHubLoginCheck | null;
  /** Ghi đè kết quả của tài khoản (một hàng mỗi tài khoản). Idempotent. */
  save(check: GitHubLoginCheck): void;
}
