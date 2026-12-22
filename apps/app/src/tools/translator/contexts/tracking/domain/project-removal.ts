import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { effectiveClosed } from "./effective-closed.ts";
import type { AddedBy, IssueBoard, ProjectSource } from "./issue.ts";

/**
 * Gỡ board (120a, ADR-0056 QĐ 1, QĐ 5): quyết định quyền gỡ và kế hoạch dọn. Thuần, không I/O.
 */

/** Lý do từ chối gỡ (mã ổn định: HTTP 409, dòng log). */
export type ProjectRemovalDenial = "config_project" | "not_adder" | "shared_with_others";

export type ProjectRemovalDecision = { readonly ok: true } | { readonly ok: false; readonly reason: ProjectRemovalDenial };

/**
 * Người xem của board (port `ProjectAudience`, D-6): `memberIds` = tài khoản vai trò member có hàng quyền board (kể cả đang khoá);
 * `activeInviteCount` = số link mời còn hiệu lực có board trong quyền mẫu.
 */
export interface ProjectAudienceOf {
  readonly memberIds: readonly number[];
  readonly activeInviteCount: number;
}

/** Người gỡ: `userId` của Identity (mờ với Tracking), phạm vi project của người đó trong translator. */
export interface ProjectRemover {
  readonly userId: number;
  readonly scope: ProjectScope;
}

/**
 * Quyết định quyền gỡ (D-1). Thứ tự: board nguồn `config` → `config_project` (mọi vai trò); phạm vi `all` → được; không phải người
 * thêm (kể cả `addedBy = null`) → `not_adder`; còn member khác người gỡ được xem hoặc còn link mời hiệu lực có board →
 * `shared_with_others`; còn lại được. Kiểm "trong phạm vi" là việc của use case, trước hàm này.
 */
export function projectRemovalDecision(
  project: { readonly source: ProjectSource; readonly addedBy: AddedBy | null },
  remover: ProjectRemover,
  audience: ProjectAudienceOf,
): ProjectRemovalDecision {
  if (project.source === "config") return { ok: false, reason: "config_project" };
  if (remover.scope.kind === "all") return { ok: true };
  if (project.addedBy?.userId !== remover.userId) return { ok: false, reason: "not_adder" };
  if (audience.memberIds.some((id) => id !== remover.userId) || audience.activeInviteCount > 0) return { ok: false, reason: "shared_with_others" };
  return { ok: true };
}

/** Issue giữ lại khi gỡ board: `closed` = đóng hiệu lực tính lại trên các board còn lại. */
export interface KeptIssue {
  readonly issueId: string;
  readonly closed: boolean;
}

/** Kế hoạch dọn (D-2): issue xoá hẳn và issue giữ (chỉ mất hàng `project_issue` của board). */
export interface RemovalPlan {
  readonly purge: readonly string[];
  readonly keep: readonly KeptIssue[];
}

type PlanBoard = Pick<IssueBoard, "projectId" | "issueId" | "closed" | "onBoard" | "projectActive">;

/**
 * Kế hoạch dọn khi gỡ board `projectId` (D-2, ADR-0056 QĐ 1). `boards` = `listBoardsOf(issue của board)` (mọi hàng `project_issue`
 * của các issue đó, mọi project). Issue **giữ** ⇔ có hàng `project_issue` của project **khác**, đang theo dõi, bất kể `onBoard`;
 * còn lại (không hàng khác, hoặc chỉ hàng của project đã bỏ) → **xoá**. `closed` của issue giữ = `effectiveClosed` trên các board còn
 * lại đang tính (đang theo dõi, `onBoard`); issue không còn nằm trên board nào đang theo dõi thì tính trên các hàng còn lại của
 * project đang theo dõi. Thứ tự issue theo lần xuất hiện đầu trong `boards`.
 */
export function removalPlan(projectId: string, boards: readonly PlanBoard[]): RemovalPlan {
  const issueIds: string[] = [];
  const seen = new Set<string>();
  for (const b of boards) {
    if (b.projectId !== projectId || seen.has(b.issueId)) continue;
    seen.add(b.issueId);
    issueIds.push(b.issueId);
  }
  const purge: string[] = [];
  const keep: KeptIssue[] = [];
  for (const issueId of issueIds) {
    const remaining = boards.filter((b) => b.issueId === issueId && b.projectId !== projectId && b.projectActive);
    if (remaining.length === 0) {
      purge.push(issueId);
      continue;
    }
    const counted = remaining.filter((b) => b.onBoard);
    const basis = counted.length > 0 ? counted : remaining;
    const [first, ...others] = basis as [PlanBoard, ...PlanBoard[]];
    keep.push({ issueId, closed: effectiveClosed(first.closed, others) });
  }
  return { purge, keep };
}
