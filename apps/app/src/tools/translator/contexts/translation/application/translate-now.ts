import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { translateNowSelection } from "../domain/translate-now-selection.ts";
import type { IssueContentReader } from "./issue-content-reader.port.ts";
import type { TranslationJobRepository } from "./translation-job-repository.port.ts";

export type TranslateNowResult = { readonly kind: "issue_not_found" } | { readonly kind: "queued"; readonly count: number };

export interface TranslateNowDeps {
  readonly reader: IssueContentReader;
  readonly jobs: TranslationJobRepository;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

/**
 * Dịch ngay (011): đưa mọi nội dung cần dịch của một issue (`translateNowSelection`) vào hàng đợi với `reason = requested`.
 * Đọc, chọn, ghi trong một `UnitOfWork.run` (đồng bộ) nên bấm lặp hoặc đua với poll không tạo mục trùng.
 * Issue chỉ có mốc (không có nội dung) → `queued` với `count = 0`.
 */
export class TranslateNow {
  constructor(private readonly deps: TranslateNowDeps) {}

  run(issueId: string): TranslateNowResult {
    const { reader, jobs, unitOfWork, clock } = this.deps;
    return unitOfWork.run((): TranslateNowResult => {
      const view = reader.readAll(issueId);
      if (!view) return { kind: "issue_not_found" };
      const contentIds = translateNowSelection(view.contents, jobs.listTranslationsForIssue(issueId), jobs.listJobsForIssue(issueId));
      if (contentIds.length === 0) return { kind: "queued", count: 0 };
      jobs.requestTranslation({ projectId: view.projectId, issueId, contentIds, occurredAt: clock.now().toISOString() });
      return { kind: "queued", count: contentIds.length };
    });
  }
}
