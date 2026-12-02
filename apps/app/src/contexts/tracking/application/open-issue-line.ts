import type { OpenIssueResult } from "./load-issue-on-demand.ts";

/** Dòng log `[open-issue] …`: chỉ mã và số; không URL, owner, repo, số issue, node id (011). */
export function formatOpenIssueLine(result: OpenIssueResult): string {
  switch (result.kind) {
    case "opened":
      return `[open-issue] OK events=${result.events}`;
    case "issue_not_found":
      return "[open-issue] NOT_FOUND";
    case "issue_not_on_board":
      return "[open-issue] NOT_ON_BOARD";
    case "invalid_url":
      return `[open-issue] INVALID reason=${result.reason}`;
    case "github_failed":
      return `[open-issue] FAIL reason=${result.reason}`;
  }
}
