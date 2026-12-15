import { assigneeKeyOf, currentAssignees } from "../domain/assignee-change.ts";
import type { StoredIssue } from "../domain/issue.ts";
import { isAssignedTo, relevanceFor, type RelevanceContent } from "../domain/relevance.ts";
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
