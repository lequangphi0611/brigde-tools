import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import type { ViewerId } from "../../../../../shared/viewer.ts";
import { isIssueInScope } from "../domain/issue-scope.ts";
import type { ManualInterest } from "../domain/relevance.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export type IssueInterestResult = { readonly kind: "issue_not_found" } | { readonly kind: "ok" };

interface Deps {
  readonly repository: TrackingRepository;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

/**
 * Ghi bản ghi Quan tâm tay (106 D-3) của chính người xem: issue không có hoặc ngoài phạm vi (031) → `issue_not_found`; còn lại ghi
 * `{ state, at: Clock }` (ghi đè). Không kiểm GitHub login (bản ghi theo người xem), nhận cả issue chỉ có mốc. Không event, không job,
 * không đổi `listening`, dấu đọc, mốc đọc.
 */
function saveInterest(deps: Deps, viewer: ViewerId, issueId: string, scope: ProjectScope, state: ManualInterest["state"]): IssueInterestResult {
  const { repository, unitOfWork, clock } = deps;
  return unitOfWork.run((): IssueInterestResult => {
    if (!repository.getIssue(issueId)) return { kind: "issue_not_found" };
    const boards = scope.kind === "all" ? [] : repository.listBoardsOf([issueId]);
    if (!isIssueInScope(boards, scope)) return { kind: "issue_not_found" };
    repository.saveManualInterest(viewer, issueId, { state, at: clock.now().toISOString() });
    return { kind: "ok" };
  });
}

/** "Quan tâm" (106): bản ghi tay `on` lúc bấm. Idempotent về kết quả (bấm lại chỉ đổi `at`). */
export class MarkIssueInterested {
  constructor(private readonly deps: Deps) {}

  run(viewer: ViewerId, issueId: string, scope: ProjectScope): IssueInterestResult {
    return saveInterest(this.deps, viewer, issueId, scope, "on");
  }
}

/** "Bỏ quan tâm" (106): bản ghi tay `off` lúc bấm; gỡ cả Quan tâm tự bật có trước đó (nguồn mới hơn hẳn bật lại). */
export class RemoveIssueInterest {
  constructor(private readonly deps: Deps) {}

  run(viewer: ViewerId, issueId: string, scope: ProjectScope): IssueInterestResult {
    return saveInterest(this.deps, viewer, issueId, scope, "off");
  }
}
