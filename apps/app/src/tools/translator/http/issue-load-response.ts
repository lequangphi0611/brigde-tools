import type { ProjectScope } from "../../../shared/project-scope.ts";
import type { LoadIssueResult, OpenIssueResult } from "../contexts/tracking/application/load-issue-on-demand.ts";

/** Phản hồi HTTP của `open-by-url` / `:id/load` (011, 023, 117 D-3): mã trạng thái + thân JSON. */
export interface IssueLoadResponse {
  readonly status: 200 | 400 | 404 | 409 | 502;
  readonly body: Readonly<Record<string, string>>;
}

const NOT_ON_BOARD: IssueLoadResponse = { status: 409, body: { error: "issue_not_on_board" } };
const NOT_FOUND: IssueLoadResponse = { status: 404, body: { error: "issue_not_found" } };

/**
 * `POST /api/issues/open-by-url` (117 D-3): "không tồn tại" của route theo URL là "không nằm trên board" (409). Phạm vi `only` (member)
 * gộp ba ca thành cùng `409 issue_not_on_board` thân giống hệt: GitHub không có issue (`issue_not_found`, không lộ issue/repo nào tồn tại
 * trên GHES qua `gh` của admin), không nằm trên board nào, nằm trên board ngoài phạm vi. Phạm vi `all` (admin) giữ phân biệt 011.
 */
export function openIssueResponse(result: OpenIssueResult, scope: ProjectScope): IssueLoadResponse {
  switch (result.kind) {
    case "opened":
      return { status: 200, body: { issueId: result.issueId } };
    case "invalid_url":
      return { status: 400, body: { error: result.reason } };
    case "issue_not_found":
      return scope.kind === "all" ? NOT_FOUND : NOT_ON_BOARD;
    case "issue_not_on_board":
    case "out_of_scope":
      return NOT_ON_BOARD;
    case "github_failed":
      return { status: 502, body: { error: "github_failed", reason: result.reason } };
  }
}

/**
 * `POST /api/issues/:id/load` (117 D-3): "không tồn tại" của route theo node id là `404 issue_not_found`; ngoài phạm vi trả đúng thân đó
 * (như trang issue, 031). Các mã khác như nhau cho mọi phạm vi.
 */
export function loadIssueResponse(result: LoadIssueResult, _scope: ProjectScope): IssueLoadResponse {
  switch (result.kind) {
    case "opened":
      return { status: 200, body: { issueId: result.issueId } };
    case "issue_not_found":
    case "out_of_scope":
      return NOT_FOUND;
    case "issue_unavailable":
      return { status: 404, body: { error: "issue_unavailable" } };
    case "github_failed":
      return { status: 502, body: { error: "github_failed", reason: result.reason } };
  }
}
