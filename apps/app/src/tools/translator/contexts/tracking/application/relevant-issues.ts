import { assigneeKeyOf, currentAssignees } from "../domain/assignee-change.ts";
import type { StoredIssue } from "../domain/issue.ts";
import { isAssignedTo, relevanceFor, type RelevanceContent, type RelevanceReason } from "../domain/relevance.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

/**
 * 105 (D-5/D-6): giữ các mục có issue liên quan tới người có login `relevantTo` (đang assign: tập quan sát, không thì `issue.assignees`;
 * hoặc Quan tâm tự bật: mention, comment của họ). `relevantTo = null` (chưa khớp) → giữ nguyên. Chỉ đọc siêu dữ liệu content (không `text`).
 * Gọi trong `UnitOfWork.run` của người gọi (cùng snapshot).
 */
export function keepRelevant<T extends { readonly issue: Pick<StoredIssue, "id" | "assignees"> }>(
  repository: Pick<TrackingRepository, "getAssigneeSets" | "listRelevanceContents">,
  items: readonly T[],
  relevantTo: string | null,
): T[] {
  if (relevantTo === null) return [...items];
  if (items.length === 0) return [];
  const loginKey = assigneeKeyOf(relevantTo);
  const sets = repository.getAssigneeSets(items.map((u) => u.issue.id));
  // Đang assign thì đã liên quan: chỉ đọc siêu dữ liệu content của issue còn lại (Quan tâm tự bật).
  const assigned = new Set(items.filter((u) => isAssignedTo(currentAssignees(sets.get(u.issue.id), u.issue.assignees), loginKey)).map((u) => u.issue.id));
  const rest = items.map((u) => u.issue.id).filter((id) => !assigned.has(id));
  const contents = rest.length > 0 ? repository.listRelevanceContents(rest) : new Map<string, RelevanceContent[]>();
  return items.filter(
    (u) =>
      assigned.has(u.issue.id) ||
      relevanceFor({ assignees: currentAssignees(sets.get(u.issue.id), u.issue.assignees), contents: contents.get(u.issue.id) ?? [] }, loginKey).relevant,
  );
}

/**
 * 109 (D-2): lý do liên quan của từng issue trong `issues` với người có login `relevantTo`, theo thứ tự ưu tiên (`relevanceFor`).
 * Dùng cho các mục chuông được trả về (≤ `UNREAD_ITEMS_LIMIT`), nên đọc siêu dữ liệu content của mọi issue (cả issue đang assign, để có
 * lý do phụ) trong một lời gọi; không đọc `text`. `relevantTo = null` (chưa khớp) → `null`, không đọc gì. Gọi trong `UnitOfWork.run`
 * của người gọi (cùng snapshot với bước lọc).
 */
export function relevanceReasonsOf(
  repository: Pick<TrackingRepository, "getAssigneeSets" | "listRelevanceContents">,
  issues: readonly Pick<StoredIssue, "id" | "assignees">[],
  relevantTo: string | null,
): Map<string, readonly RelevanceReason[]> | null {
  if (relevantTo === null) return null;
  if (issues.length === 0) return new Map();
  const loginKey = assigneeKeyOf(relevantTo);
  const ids = issues.map((i) => i.id);
  const sets = repository.getAssigneeSets(ids);
  const contents = repository.listRelevanceContents(ids);
  return new Map(
    issues.map((i) => [i.id, relevanceFor({ assignees: currentAssignees(sets.get(i.id), i.assignees), contents: contents.get(i.id) ?? [] }, loginKey).reasons]),
  );
}
