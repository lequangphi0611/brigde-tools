import type { GitHubUserDirectory, GitHubUserLookup } from "../../contexts/identity-access/application/github-user-directory.port.ts";

/** Giới hạn một lần tra (104, D-2). */
export const GITHUB_USER_LOOKUP_TIMEOUT_MS = 5_000;

const REASON = /^[a-z][a-z_]{0,39}$/;

/** `GitHubFailure` của translator, nhận theo cấu trúc (Identity không import tool). Mã lạ → `process_failed`. */
function reasonOf(error: unknown): string {
  if (error instanceof Error && error.name === "GitHubFailure") {
    const reason: unknown = (error as { reason?: unknown }).reason;
    if (typeof reason === "string" && REASON.test(reason)) return reason;
  }
  return "process_failed";
}

/**
 * Adapter `GitHubUserDirectory` bọc một nguồn có `findUser(login)` (ở composition root: `GitHubGateway` thật hoặc `FakeGitHub`).
 * Quá `timeoutMs` → `unavailable("timeout")`; `GitHubFailure` → `unavailable(<reason>)`; lỗi khác → `unavailable("process_failed")`.
 */
export function createGitHubUserDirectory(
  source: { findUser(login: string): Promise<{ readonly login: string } | null> },
  timeoutMs = GITHUB_USER_LOOKUP_TIMEOUT_MS,
): GitHubUserDirectory {
  return {
    async find(login) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<GitHubUserLookup>((resolve) => {
        timer = setTimeout(() => resolve({ kind: "unavailable", reason: "timeout" }), timeoutMs);
      });
      const lookup = source.findUser(login).then(
        (found): GitHubUserLookup => (found === null ? { kind: "not_found" } : { kind: "found", login: found.login }),
        (error: unknown): GitHubUserLookup => ({ kind: "unavailable", reason: reasonOf(error) }),
      );
      try {
        return await Promise.race([lookup, timeout]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
  };
}
