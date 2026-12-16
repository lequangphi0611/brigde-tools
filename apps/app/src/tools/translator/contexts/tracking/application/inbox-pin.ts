import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import type { ViewerId } from "../../../../../shared/viewer.ts";
import { isIssueInScope } from "../domain/issue-scope.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export type InboxPinResult = { readonly kind: "issue_not_found" } | { readonly kind: "ok" };

interface Deps {
  readonly repository: TrackingRepository;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

/** Issue có và trong phạm vi project của người gọi (031), như `issue-interest.ts`. Gọi trong `UnitOfWork`. */
function issueVisible(repository: TrackingRepository, issueId: string, scope: ProjectScope): boolean {
  if (!repository.getIssue(issueId)) return false;
  const boards = scope.kind === "all" ? [] : repository.listBoardsOf([issueId]);
  return isIssueInScope(boards, scope);
}

/**
 * "Ghim" ở Inbox (111 D-2) cho chính người xem: issue không có hoặc ngoài phạm vi → `issue_not_found`; còn lại ghim lúc `Clock`.
 * Ghim **mới** ghi bản ghi Quan tâm tay `on` cùng giờ, trong cùng transaction (ADR-0050 "Bổ sung (111)"); ghim lặp không ghi gì
 * (giữ `pinnedAt` cũ, không đè một lần Bỏ quan tâm sau đó). Không kiểm GitHub login, nhận cả issue chỉ có mốc. Không event, không job,
 * không đổi `listening`, dấu đọc, mốc đọc.
 */
export class PinInboxIssue {
  constructor(private readonly deps: Deps) {}

  run(viewer: ViewerId, issueId: string, scope: ProjectScope): InboxPinResult {
    const { repository, unitOfWork, clock } = this.deps;
    return unitOfWork.run((): InboxPinResult => {
      if (!issueVisible(repository, issueId, scope)) return { kind: "issue_not_found" };
      const now = clock.now().toISOString();
      if (repository.saveInboxPin(viewer, issueId, now)) repository.saveManualInterest(viewer, issueId, { state: "on", at: now });
      return { kind: "ok" };
    });
  }
}

/** "Bỏ ghim" (111 D-2): xoá ghim (không có cũng `ok`). Không đụng bản ghi Quan tâm. */
export class UnpinInboxIssue {
  constructor(private readonly deps: Deps) {}

  run(viewer: ViewerId, issueId: string, scope: ProjectScope): InboxPinResult {
    const { repository, unitOfWork } = this.deps;
    return unitOfWork.run((): InboxPinResult => {
      if (!issueVisible(repository, issueId, scope)) return { kind: "issue_not_found" };
      repository.deleteInboxPin(viewer, issueId);
      return { kind: "ok" };
    });
  }
}
