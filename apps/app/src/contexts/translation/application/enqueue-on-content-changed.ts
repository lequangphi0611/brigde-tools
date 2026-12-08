import type { ContentChanged } from "../../../tools/translator/shared/events/tracking-events.ts";
import type { TranslationJobRepository } from "./translation-job-repository.port.ts";

/**
 * Handler của `ContentChanged` (ADR-0011, ADR-0012): tạo, gộp hoặc mở lại job của issue. Đồng bộ, chạy trong transaction
 * của Tracking; chỉ ghi bảng job, không gọi translator. Lỗi ném ra để transaction của issue đó rollback.
 */
export class EnqueueOnContentChanged {
  constructor(private readonly jobs: TranslationJobRepository) {}

  handle = (event: ContentChanged): void => {
    this.jobs.enqueue({
      projectId: event.projectId,
      issueId: event.issueId,
      contentIds: event.contentIds,
      reason: event.reason,
      occurredAt: event.occurredAt,
    });
  };
}
