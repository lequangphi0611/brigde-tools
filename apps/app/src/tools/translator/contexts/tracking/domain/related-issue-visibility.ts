import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import type { IssueBoard } from "./issue.ts";
import { isIssueInScope } from "./issue-scope.ts";

/**
 * Cách người xem thấy một issue liên quan (cha hoặc con, 054a D-6, ADR-0058 QĐ 7):
 * - `in_app`: issue của app trong phạm vi → đủ dòng;
 * - `hidden`: **con/cha ngoài phạm vi**, chỉ đếm, không lộ số, title, repo, id (luật 031);
 * - `off_board`: **con/cha ngoài board** (không thuộc board đang theo dõi nào), thẻ title + link từ dữ liệu quan hệ đã lưu.
 * Node không đọc được (`null`) là **con không đọc được**, bên gọi đếm riêng (`inaccessible`).
 */
export type RelatedIssueVisibility = "in_app" | "hidden" | "off_board";

export interface RelatedIssueVisibilityInput {
  /** Issue liên quan có hàng `issue` trong app. */
  readonly stored: boolean;
  /** Hàng `project_issue` của issue liên quan (như `listBoardsOf`); rỗng khi không có hàng `issue`. */
  readonly boards: readonly Pick<IssueBoard, "projectId" | "onBoard" | "projectActive">[];
  readonly scope: ProjectScope;
  /** `owner/name` của issue liên quan (từ quan hệ đã lưu). */
  readonly repo: string;
  /** `owner/name` của issue đang xem; `null` = chưa biết. */
  readonly viewedRepo: string | null;
}

/**
 * Phân loại (thuần): (1) có hàng `issue` và trong phạm vi (`isIssueInScope`; phạm vi `all` luôn đúng) → `in_app`; (2) có hàng `issue`
 * và đang nằm trên một board đang theo dõi (ngoài phạm vi) → `hidden`; (3) còn lại là ngoài board: phạm vi `all` (admin) luôn thấy
 * thẻ; phạm vi `only` (member) thấy thẻ khi cùng repo với issue đang xem (không phân biệt hoa thường), khác repo → `hidden`
 * (GATE 1 Câu 1 = C: thẻ lấy bằng `gh` của admin, member có thể không có quyền repo khác trên GHES).
 */
export function relatedIssueVisibility(input: RelatedIssueVisibilityInput): RelatedIssueVisibility {
  const { stored, boards, scope, repo, viewedRepo } = input;
  if (stored && isIssueInScope(boards, scope)) return "in_app";
  if (stored && boards.some((b) => b.onBoard && b.projectActive)) return "hidden";
  if (scope.kind === "all") return "off_board";
  return viewedRepo !== null && viewedRepo.toLowerCase() === repo.toLowerCase() ? "off_board" : "hidden";
}
