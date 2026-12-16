import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import type { ViewerId } from "../../../../../shared/viewer.ts";
import type { StoredIssue } from "../domain/issue.ts";
import { isIssueInScope } from "../domain/issue-scope.ts";
import { coveredByUpTo, isUnread, markReadFor, markUnreadFor, readStateFor } from "../domain/read-state.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";
import { keepRelevant } from "./relevant-issues.ts";

export type MarkIssueResult =
  | { readonly kind: "issue_not_found" }
  /** Issue chỉ có mốc (chưa có nội dung): không có gì để đọc. */
  | { readonly kind: "issue_not_loaded" }
  | { readonly kind: "ok"; readonly unread: boolean };

interface Deps {
  readonly repository: TrackingRepository;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

type Found = { readonly kind: "found"; readonly issue: StoredIssue } | { readonly kind: "issue_not_found" } | { readonly kind: "issue_not_loaded" };

/** Issue mà người xem được đọc/ghi read state (103): không có hoặc ngoài phạm vi (031) → `issue_not_found`; chỉ có mốc → `issue_not_loaded`. */
function findForViewer(repository: TrackingRepository, issueId: string, scope: ProjectScope): Found {
  const issue = repository.getIssue(issueId);
  if (!issue) return { kind: "issue_not_found" };
  const boards = scope.kind === "all" ? [] : repository.listBoardsOf([issueId]);
  if (!isIssueInScope(boards, scope)) return { kind: "issue_not_found" };
  if (!issue.contentsLoaded) return { kind: "issue_not_loaded" };
  return { kind: "found", issue };
}

/**
 * Đánh dấu đã đọc tới `upTo` (006b) trên dấu đọc của chính người xem (103): không xoá chưa đọc nếu có bản dịch mới hơn `upTo`;
 * không đổi read state của người khác. Idempotent.
 */
export class MarkIssueRead {
  constructor(private readonly deps: Deps) {}

  run(viewer: ViewerId, issueId: string, upTo: string | null, scope: ProjectScope): MarkIssueResult {
    const { repository, unitOfWork } = this.deps;
    return unitOfWork.run((): MarkIssueResult => {
      const found = findForViewer(repository, issueId, scope);
      if (found.kind !== "found") return found;
      const mark = repository.getReadMark(viewer, issueId);
      const state = readStateFor({ lastTranslatedAt: repository.getLastTranslatedAt(issueId) ?? null }, mark, repository.getReadStart(viewer));
      const result = markReadFor(state, mark, upTo);
      if (result.changed) repository.saveReadMark(viewer, issueId, result.mark);
      return { kind: "ok", unread: isUnread(result.state) };
    });
  }
}

/** Đánh dấu chưa đọc (006b) trên dấu đọc của chính người xem (103): `unreadSince ??= now` (giờ từ `Clock`). Idempotent. */
export class MarkIssueUnread {
  constructor(private readonly deps: Deps) {}

  run(viewer: ViewerId, issueId: string, scope: ProjectScope): MarkIssueResult {
    const { repository, unitOfWork, clock } = this.deps;
    return unitOfWork.run((): MarkIssueResult => {
      const found = findForViewer(repository, issueId, scope);
      if (found.kind !== "found") return found;
      repository.saveReadMark(viewer, issueId, markUnreadFor(repository.getReadMark(viewer, issueId), clock.now().toISOString()));
      return { kind: "ok", unread: true };
    });
  }
}

/**
 * Đánh dấu đã đọc tới `upTo` (mốc `asOf` của danh sách chuông) mọi issue đang chưa đọc với người xem **trong phạm vi** (103);
 * bản dịch mới hơn `upTo` thì giữ (006b). Trả số issue đã đổi.
 */
export class MarkAllRead {
  constructor(private readonly deps: Pick<Deps, "repository" | "unitOfWork">) {}

  /**
   * `relevantTo` (105, D-6): login GitHub đã khớp của người xem → chỉ đánh dấu issue liên quan (đúng các issue chuông đang đếm);
   * `null` (chưa khớp) → như 103.
   */
  run(viewer: ViewerId, upTo: string, scope: ProjectScope, relevantTo: string | null = null): { readonly marked: number } {
    const { repository, unitOfWork } = this.deps;
    return unitOfWork.run(() => {
      const unread = keepRelevant(repository, viewer, repository.listUnread(viewer).filter((u) => coveredByUpTo(u.readState, upTo)), relevantTo);
      const boards = scope.kind === "all" ? [] : repository.listBoardsOf(unread.map((u) => u.issue.id));
      let marked = 0;
      for (const { issue, readState } of unread) {
        if (!isIssueInScope(boards.filter((b) => b.issueId === issue.id), scope)) continue;
        const result = markReadFor(readState, repository.getReadMark(viewer, issue.id), upTo);
        if (!result.changed) continue;
        repository.saveReadMark(viewer, issue.id, result.mark);
        marked++;
      }
      return { marked };
    });
  }
}
