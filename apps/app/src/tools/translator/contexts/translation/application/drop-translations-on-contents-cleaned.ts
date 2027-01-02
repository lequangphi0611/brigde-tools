import type { IssueContentsCleaned } from "../../../shared/events/tracking-events.ts";
import type { TranslationJobRepository } from "./translation-job-repository.port.ts";

/**
 * Handler của `IssueContentsCleaned` (230, ADR-0089): xoá bản dịch của nội dung vừa dọn, trừ title, và job dịch hỏng còn sót vì nội dung của nó không còn.
 * Bộ đệm bản dịch không đụng: nó dọn theo tuổi, riêng (231). Đồng bộ, trong transaction của Tracking; ném thì cả lô được hoàn lại.
 */
export class DropTranslationsOnContentsCleaned {
  constructor(private readonly jobs: TranslationJobRepository) {}

  handle = (event: IssueContentsCleaned): void => {
    for (const issueId of event.issueIds) this.jobs.cancelForIssue(issueId, event.occurredAt);
    this.jobs.deleteTranslationsForIssues(event.issueIds, event.keptContentIds);
  };
}
