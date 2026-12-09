import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { inScope } from "../../../../../shared/project-scope.ts";
import type { IssueBoard } from "./issue.ts";

type ScopeBoard = Pick<IssueBoard, "projectId" | "onBoard" | "projectActive">;

/**
 * Board của issue mà người xem thấy (031, D-1): đang chứa issue (`onBoard`), của project đang theo dõi và nằm trong phạm vi.
 * `boards` theo thứ tự `seq` của project (như `listBoardsOf`) nên kết quả là board có `seq` nhỏ nhất; `undefined` = không thấy.
 */
export function scopedBoardOf<B extends ScopeBoard>(boards: readonly B[], scope: ProjectScope): B | undefined {
  return boards.find((b) => b.onBoard && b.projectActive && inScope(scope, b.projectId));
}

/**
 * Issue trong phạm vi (031, D-1): phạm vi `all` luôn đúng; `only` cần có `scopedBoardOf`.
 * Ngoài phạm vi = không tồn tại với người xem.
 */
export function isIssueInScope(boards: readonly ScopeBoard[], scope: ProjectScope): boolean {
  return scope.kind === "all" || scopedBoardOf(boards, scope) !== undefined;
}

/** Người xem có thấy trạng thái đọc / chưa đọc không (031): chỉ phạm vi `all` (admin); member thấy trung tính. */
export function seesReadState(scope: ProjectScope): boolean {
  return scope.kind === "all";
}
