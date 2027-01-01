import type { ContentChanged } from "../../../shared/events/tracking-events.ts";
import type { IssueContentReader } from "./issue-content-reader.port.ts";
import type { TranslationJobRepository } from "./translation-job-repository.port.ts";

/**
 * Handler của `ContentChanged` (ADR-0011, ADR-0012): tạo, gộp hoặc mở lại job của issue. Đồng bộ, chạy trong transaction
 * của Tracking; chỉ ghi bảng job, không gọi translator. Lỗi ném ra để transaction của issue đó rollback.
 * (231) Dịch bù (`catch_up`) bỏ qua nội dung đang có bản dịch đúng: bộ đệm đã dọn thì dịch lại là trả tiền lần nữa cho cùng một chữ.
 */
export class EnqueueOnContentChanged {
  constructor(
    private readonly jobs: TranslationJobRepository,
    private readonly reader: Pick<IssueContentReader, "read">,
  ) {}

  handle = (event: ContentChanged): void => {
    const contentIds = event.reason === "catch_up" ? this.untranslated(event.issueId, event.contentIds) : event.contentIds;
    if (contentIds.length === 0) return;
    this.jobs.enqueue({
      projectId: event.projectId,
      issueId: event.issueId,
      contentIds,
      reason: event.reason,
      occurredAt: event.occurredAt,
    });
  };

  private untranslated(issueId: string, contentIds: readonly string[]): readonly string[] {
    const hashes = new Map(this.reader.read(issueId, contentIds)?.contents.map((c) => [c.contentId, c.hash]));
    const current = new Set(this.jobs.listTranslations(contentIds).filter((t) => t.sourceHash === hashes.get(t.contentId)).map((t) => t.contentId));
    return contentIds.filter((id) => !current.has(id));
  }
}
