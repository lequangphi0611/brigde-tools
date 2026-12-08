import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { markRead, markUnread, isUnread } from "../domain/read-state.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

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

/** Đánh dấu đã đọc tới `upTo` (006b): không xoá chưa đọc nếu có bản dịch mới hơn `upTo`. Idempotent. */
export class MarkIssueRead {
  constructor(private readonly deps: Deps) {}

  run(issueId: string, upTo: string | null): MarkIssueResult {
    const { repository, unitOfWork } = this.deps;
    return unitOfWork.run((): MarkIssueResult => {
      const issue = repository.getIssue(issueId);
      if (!issue) return { kind: "issue_not_found" };
      if (!issue.contentsLoaded) return { kind: "issue_not_loaded" };
      const state = repository.getReadState(issueId);
      if (!state) return { kind: "issue_not_found" };
      const result = markRead(state, upTo);
      if (result.changed) repository.updateReadState(issueId, result.state);
      return { kind: "ok", unread: isUnread(result.state) };
    });
  }
}

/** Đánh dấu chưa đọc (006b): `unreadSince = unreadSince ?? now` (giờ từ `Clock`). Idempotent. */
export class MarkIssueUnread {
  constructor(private readonly deps: Deps) {}

  run(issueId: string): MarkIssueResult {
    const { repository, unitOfWork, clock } = this.deps;
    return unitOfWork.run((): MarkIssueResult => {
      const issue = repository.getIssue(issueId);
      if (!issue) return { kind: "issue_not_found" };
      if (!issue.contentsLoaded) return { kind: "issue_not_loaded" };
      const state = repository.getReadState(issueId);
      if (!state) return { kind: "issue_not_found" };
      const next = markUnread(state, clock.now().toISOString());
      repository.updateReadState(issueId, next);
      return { kind: "ok", unread: true };
    });
  }
}

/** Đánh dấu mọi issue chưa đọc là đã đọc tới `upTo` (mốc `asOf` của danh sách chuông). Trả số issue đã đổi. */
export class MarkAllRead {
  constructor(private readonly deps: Pick<Deps, "repository" | "unitOfWork">) {}

  run(upTo: string): { readonly marked: number } {
    const { repository, unitOfWork } = this.deps;
    return unitOfWork.run(() => ({ marked: repository.markAllRead(upTo) }));
  }
}
