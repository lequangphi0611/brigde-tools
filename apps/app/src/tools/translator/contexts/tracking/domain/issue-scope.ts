import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { inScope } from "../../../../../shared/project-scope.ts";
import type { IssueBoard } from "./issue.ts";

/**
 * Issue trong phạm vi (031, D-1): phạm vi `all` luôn đúng; `only` cần ít nhất một board đang chứa issue (`onBoard`),
 * của project đang theo dõi và nằm trong phạm vi. Ngoài phạm vi = không tồn tại với người xem.
 */
export function isIssueInScope(boards: readonly Pick<IssueBoard, "projectId" | "onBoard" | "projectActive">[], scope: ProjectScope): boolean {
  if (scope.kind === "all") return true;
  return boards.some((b) => b.onBoard && b.projectActive && inScope(scope, b.projectId));
}
