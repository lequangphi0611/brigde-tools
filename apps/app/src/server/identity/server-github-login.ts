import type { ServerGitHubLogin } from "../../contexts/identity-access/application/server-github-login.port.ts";

/**
 * Adapter `ServerGitHubLogin` bọc một nguồn có `checkAccess()` (cấu trúc, để context nền tảng không import tool; ở
 * composition root truyền `GitHubGateway`). Lỗi hoặc quá hạn → `null`, không ném.
 */
export function createServerGitHubLogin(source: { checkAccess(): Promise<{ readonly login: string }> }, timeoutMs = 5_000): ServerGitHubLogin {
  return {
    async currentLogin() {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeout = new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), timeoutMs);
        });
        const access = await Promise.race([source.checkAccess(), timeout]);
        return access === null ? null : access.login;
      } catch {
        return null;
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
  };
}
