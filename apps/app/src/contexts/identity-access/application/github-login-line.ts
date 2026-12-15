import type { GitHubLoginCheckResult } from "../domain/github-login.ts";

/**
 * Dòng `[auth]` của GitHub login (104, D-5). KHÔNG BAO GIỜ in login (đã gõ, hiệu lực hay GitHub trả về): chỉ id tài khoản,
 * nguồn, mã kết quả và mã lỗi.
 */
export const githubLoginLine = {
  set: (userId: number, source: "username" | "custom"): string => `[auth] GITHUB_LOGIN_SET user=${userId} source=${source}`,
  check: (userId: number, result: GitHubLoginCheckResult, reason: string | null): string =>
    `[auth] GITHUB_LOGIN_CHECK user=${userId} result=${result}${result === "unchecked" && reason !== null ? ` reason=${reason}` : ""}`,
};
