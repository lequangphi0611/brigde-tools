import type { ProjectRemoved } from "../../../shared/events/tracking-events.ts";
import type { TranslationJobRepository } from "./translation-job-repository.port.ts";

/**
 * Handler của `ProjectRemoved` (120a, ADR-0056 QĐ 2, ADR-0011): với mỗi issue bị xoá khi gỡ board, huỷ job như Huỷ dịch (ADR-0020:
 * xoá job chờ/lỗi, đặt `cancelRequestedAt` cho job đang chạy để worker bỏ kết quả) rồi xoá `content_translation` của issue. Đồng bộ,
 * trong transaction của `RemoveProject`; không phát `IssueTranslationCancelled` (issue đã bị xoá). Lỗi ném ra → rollback cả việc gỡ.
 */
export class PurgeTranslationsOnProjectRemoved {
  constructor(private readonly jobs: TranslationJobRepository) {}

  handle = (event: ProjectRemoved): void => {
    for (const issueId of event.purgedIssueIds) this.jobs.cancelForIssue(issueId, event.occurredAt);
    this.jobs.deleteTranslationsForIssues(event.purgedIssueIds);
  };
}
