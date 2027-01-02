import type { IssueAssigneesChanged } from "../../../shared/events/tracking-events.ts";
import { assigneeKeyOf } from "../domain/assignee-change.ts";
import { markAssignedFor } from "../domain/read-state.ts";
import type { GitHubLoginOwners } from "./github-login-owners.port.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

/**
 * Handler của `IssueAssigneesChanged` (105, D-3, ADR-0011): người xem đã khớp với login vừa được assign có dấu `assignedAt` = lúc
 * quan sát (issue chưa đọc với họ). Đồng bộ, trong transaction của `PollCycle`; chỉ ghi DB. `added` rỗng hoặc không ai khớp → không ghi.
 * Không lọc phạm vi lúc ghi (phạm vi tính lúc đọc).
 */
export class MarkUnreadOnAssigneesAdded {
  constructor(
    private readonly deps: {
      repository: Pick<TrackingRepository, "getReadMark" | "saveReadMark">;
      owners: Pick<GitHubLoginOwners, "matchedViewersOf">;
    },
  ) {}

  handle = (event: IssueAssigneesChanged): void => {
    if (event.added.length === 0) return;
    const { repository, owners } = this.deps;
    const viewers = owners.matchedViewersOf([...new Set(event.added.map(assigneeKeyOf))]);
    for (const viewer of new Set(viewers)) {
      repository.saveReadMark(viewer, event.issueId, markAssignedFor(repository.getReadMark(viewer, event.issueId), event.occurredAt));
    }
  };
}
