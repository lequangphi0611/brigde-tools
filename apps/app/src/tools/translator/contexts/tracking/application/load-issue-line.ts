import type { LoadIssueResult } from "./load-issue-on-demand.ts";

/** Dòng log `[load-issue] …` (023): chỉ mã và số; không id, repo, số issue, title, người gọi (117). */
export function formatLoadIssueLine(result: LoadIssueResult): string {
  switch (result.kind) {
    case "opened":
      return `[load-issue] OK events=${result.events}`;
    case "issue_not_found":
      return "[load-issue] NOT_FOUND";
    case "issue_unavailable":
      return "[load-issue] UNAVAILABLE";
    case "out_of_scope":
      return "[load-issue] OUT_OF_SCOPE";
    case "github_failed":
      return `[load-issue] FAIL reason=${result.reason}`;
  }
}
