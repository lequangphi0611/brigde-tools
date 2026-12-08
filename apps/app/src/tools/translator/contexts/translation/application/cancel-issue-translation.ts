import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { DomainEventPublisher } from "../../../../../shared/ports/domain-event-publisher.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { IssueContentReader } from "./issue-content-reader.port.ts";
import type { TranslationJobRepository } from "./translation-job-repository.port.ts";

export type CancelIssueTranslationResult =
  | { readonly kind: "issue_not_found" }
  | {
      readonly kind: "ok";
      readonly cancelledQueued: number;
      readonly cancelledRunning: number;
      /** Job đang chạy mới bị yêu cầu huỷ: người gọi abort sau commit (ADR-0020). */
      readonly runningJobIds: readonly number[];
    };

export interface CancelIssueTranslationDeps {
  readonly reader: IssueContentReader;
  readonly jobs: TranslationJobRepository;
  readonly unitOfWork: UnitOfWork;
  readonly publisher: DomainEventPublisher;
  readonly clock: Clock;
}

/**
 * Huỷ dịch issue (006b, ADR-0020): xoá mọi job chờ/lỗi, yêu cầu huỷ job đang chạy và phát `IssueTranslationCancelled`
 * (Tracking đặt `listening = 0`) trong cùng một `UnitOfWork`. Idempotent: gọi lại vẫn ok (0/0) và phát lại event (vô hại).
 * Việc abort process đang dịch làm sau commit, ngoài use case này.
 */
export class CancelIssueTranslation {
  constructor(private readonly deps: CancelIssueTranslationDeps) {}

  run(issueId: string): CancelIssueTranslationResult {
    const { reader, jobs, unitOfWork, publisher, clock } = this.deps;
    return unitOfWork.run((): CancelIssueTranslationResult => {
      const view = reader.readAll(issueId);
      if (!view) return { kind: "issue_not_found" };
      const now = clock.now().toISOString();
      const cancelled = jobs.cancelForIssue(issueId, now);
      publisher.publish([{ type: "IssueTranslationCancelled", projectId: view.projectId, issueId, occurredAt: now }]);
      return { kind: "ok", cancelledQueued: cancelled.queued, cancelledRunning: cancelled.running, runningJobIds: cancelled.runningJobIds };
    });
  }
}
