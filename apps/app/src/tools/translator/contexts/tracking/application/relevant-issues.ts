import type { ViewerId } from "../../../../../shared/viewer.ts";
import { assigneeKeyOf, currentAssignees } from "../domain/assignee-change.ts";
import type { StoredIssue } from "../domain/issue.ts";
import { isAssignedTo, relevanceFor, type ManualInterest, type RelevanceContent, type RelevanceReason } from "../domain/relevance.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

type RelevanceReads = Pick<TrackingRepository, "getAssigneeSets" | "listRelevanceContents" | "getManualInterests">;

/**
 * 105 (D-5/D-6): giữ các mục có issue liên quan tới người có login `relevantTo` (đang assign: tập quan sát, không thì `issue.assignees`;
 * hoặc Quan tâm: nguồn tự bật mention, comment của họ). 106 (D-4): đọc bản ghi Quan tâm tay của `viewer` trong cùng snapshot; issue đang
 * assign hoặc có bản ghi `on` liên quan mà không cần đọc content; bản ghi `off` vẫn đọc content để xét nguồn mới hơn.
 * `relevantTo = null` (chưa khớp) → giữ nguyên, không đọc gì. Chỉ đọc siêu dữ liệu content (không `text`).
 * Gọi trong `UnitOfWork.run` của người gọi (cùng snapshot).
 */
export function keepRelevant<T extends { readonly issue: Pick<StoredIssue, "id" | "assignees"> }>(
  repository: RelevanceReads,
  viewer: ViewerId,
  items: readonly T[],
  relevantTo: string | null,
): T[] {
  if (relevantTo === null) return [...items];
  if (items.length === 0) return [];
  const loginKey = assigneeKeyOf(relevantTo);
  const ids = items.map((u) => u.issue.id);
  const sets = repository.getAssigneeSets(ids);
  const manual = repository.getManualInterests(viewer, ids);
  // Đang assign hoặc Quan tâm tay thì đã liên quan: chỉ đọc siêu dữ liệu content của issue còn lại (Quan tâm tự bật).
  const settled = new Set(
    items
      .filter((u) => isAssignedTo(currentAssignees(sets.get(u.issue.id), u.issue.assignees), loginKey) || manual.get(u.issue.id)?.state === "on")
      .map((u) => u.issue.id),
  );
  const rest = ids.filter((id) => !settled.has(id));
  const contents = rest.length > 0 ? repository.listRelevanceContents(rest) : new Map<string, RelevanceContent[]>();
  return items.filter(
    (u) =>
      settled.has(u.issue.id) ||
      relevanceFor(
        { assignees: currentAssignees(sets.get(u.issue.id), u.issue.assignees), contents: contents.get(u.issue.id) ?? [], manualInterest: manual.get(u.issue.id) ?? null },
        loginKey,
      ).relevant,
  );
}

/**
 * 109 (D-2): lý do liên quan của từng issue trong `issues` với người có login `relevantTo`, theo thứ tự ưu tiên (`relevanceFor`);
 * 106: kèm bản ghi Quan tâm tay của `viewer` (cùng snapshot với bước lọc).
 * Dùng cho các mục chuông được trả về (≤ `UNREAD_ITEMS_LIMIT`) và trang issue, nên đọc siêu dữ liệu content của mọi issue (cả issue đang
 * assign, để có lý do phụ) trong một lời gọi; không đọc `text`. `relevantTo = null` (chưa khớp) → `null`, không đọc gì. Gọi trong
 * `UnitOfWork.run` của người gọi.
 */
export function relevanceReasonsOf(
  repository: RelevanceReads,
  viewer: ViewerId,
  issues: readonly Pick<StoredIssue, "id" | "assignees">[],
  relevantTo: string | null,
): Map<string, readonly RelevanceReason[]> | null {
  if (relevantTo === null) return null;
  if (issues.length === 0) return new Map();
  const loginKey = assigneeKeyOf(relevantTo);
  const ids = issues.map((i) => i.id);
  const sets = repository.getAssigneeSets(ids);
  const contents = repository.listRelevanceContents(ids);
  const manual: Map<string, ManualInterest> = repository.getManualInterests(viewer, ids);
  return new Map(
    issues.map((i) => [
      i.id,
      relevanceFor(
        { assignees: currentAssignees(sets.get(i.id), i.assignees), contents: contents.get(i.id) ?? [], manualInterest: manual.get(i.id) ?? null },
        loginKey,
      ).reasons,
    ]),
  );
}
