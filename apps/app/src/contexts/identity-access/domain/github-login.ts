/**
 * GitHub login của tài khoản (104, ADR-0049): login trên GitHub công ty mà tài khoản app tự khai, mặc định bằng username.
 * Hàm thuần: ca sai trả mã, không ném; thời gian nhận qua tham số (ISO UTC từ `Clock`).
 */
import { parseUsername } from "./username.ts";

/** Kết quả tra GitHub login (D-2): `matched` có người dùng, `not_found` không có, `unchecked` chưa kiểm được (lỗi, hết giờ). */
export type GitHubLoginCheckResult = "matched" | "not_found" | "unchecked";

/** Trạng thái GitHub login của tài khoản (tính, không lưu): kết quả tra còn hiệu lực, hoặc `unchecked` khi chưa tra login hiện tại. */
export type GitHubLoginState = GitHubLoginCheckResult;

/** Kết quả tra đã lưu (bảng `github_login_check`, một hàng mỗi tài khoản). Chỉ có hiệu lực khi `loginKey` trùng khoá login hiệu lực hiện tại. */
export interface GitHubLoginCheck {
  readonly userId: number;
  /** Login hiệu lực lúc tra, chữ thường. */
  readonly loginKey: string;
  readonly result: GitHubLoginCheckResult;
  /** Login GitHub trả về (chỉ `matched`). */
  readonly githubLogin: string | null;
  /** Mã lỗi (chỉ `unchecked`), vd `network`, `timeout`, `not_authenticated`. */
  readonly reason: string | null;
  /** ISO UTC từ `Clock`. */
  readonly checkedAt: string;
}

/** Phần của tài khoản mà GitHub login cần. `githubLogin` null = dùng username. */
export interface GitHubLoginOwner {
  readonly username: string;
  readonly githubLogin: string | null;
}

export type ParseGitHubLoginInputResult =
  | { readonly ok: true; readonly githubLogin: string | null }
  | { readonly ok: false; readonly error: "invalid_github_login" };

/** Kết quả `matched`/`not_found` dùng lại 24 giờ; `unchecked` thử lại sau 10 phút. */
export const SETTLED_CHECK_TTL_MS = 24 * 60 * 60 * 1000;
export const UNCHECKED_RETRY_MS = 10 * 60 * 1000;

/**
 * Chuỗi người dùng gõ → thiết lập GitHub login (D-1): bỏ khoảng trắng hai đầu và một `@` đầu; rỗng hoặc trùng username
 * (không phân biệt hoa thường) → `null` (dùng username); còn lại theo cú pháp của `Username`.
 */
export function parseGitHubLoginInput(input: string, username: string): ParseGitHubLoginInputResult {
  let login = input.trim();
  if (login.startsWith("@")) login = login.slice(1);
  if (login === "") return { ok: true, githubLogin: null };
  if (login.toLowerCase() === username.toLowerCase()) return { ok: true, githubLogin: null };
  const parsed = parseUsername(login);
  if (!parsed.ok) return { ok: false, error: "invalid_github_login" };
  return { ok: true, githubLogin: login };
}

/** Login hiệu lực = login tự đặt, không thì username. */
export function effectiveGitHubLogin(account: GitHubLoginOwner): string {
  return account.githubLogin ?? account.username;
}

/** Khoá so login (chữ thường). */
export function gitHubLoginKeyOf(login: string): string {
  return login.toLowerCase();
}

/** Kết quả tra còn thuộc login hiệu lực hiện tại không (đổi login hay đổi username làm kết quả cũ hết hiệu lực). */
function currentCheck(account: GitHubLoginOwner, check: GitHubLoginCheck | null): GitHubLoginCheck | null {
  return check !== null && check.loginKey === gitHubLoginKeyOf(effectiveGitHubLogin(account)) ? check : null;
}

/** Trạng thái GitHub login: vắng kết quả hoặc kết quả của login khác → `unchecked`; còn lại là kết quả đã lưu. */
export function githubLoginStatus(account: GitHubLoginOwner, check: GitHubLoginCheck | null): GitHubLoginState {
  return currentCheck(account, check)?.result ?? "unchecked";
}

/**
 * Cần tra lại không (D-2): vắng / khác khoá → có; `matched`/`not_found` từ 24 giờ, `unchecked` từ 10 phút → có;
 * `now < checkedAt` (đồng hồ lùi) → không.
 */
export function checkDue(account: GitHubLoginOwner, check: GitHubLoginCheck | null, nowIso: string): boolean {
  const current = currentCheck(account, check);
  if (current === null) return true;
  const age = new Date(nowIso).getTime() - new Date(current.checkedAt).getTime();
  if (age < 0) return false;
  return age >= (current.result === "unchecked" ? UNCHECKED_RETRY_MS : SETTLED_CHECK_TTL_MS);
}
