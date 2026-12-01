import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import { titleContentId } from "../contexts/tracking/domain/content.ts";
import type { TranslationJobRepository } from "../contexts/translation/application/translation-job-repository.port.ts";
import type { UnitOfWork } from "../shared/ports/unit-of-work.port.ts";

/** Một dòng của danh sách tối thiểu ở `/` (008). `GET /api/issues` trả `{ issues: IssueListRow[] }`. */
export interface IssueListRow {
  readonly id: string;
  readonly repo: string | null;
  readonly number: number | null;
  readonly closed: boolean;
  readonly ghUpdatedAt: string;
  readonly titleSource: string;
  readonly titleTranslation: { readonly text: string; readonly stale: boolean } | null;
}

/** Read model (ADR-0013): issue đã tải nội dung, mới cập nhật trước, mọi project. Chỉ đọc. */
export class IssueListQuery {
  constructor(
    private readonly deps: { tracking: TrackingRepository; jobs: TranslationJobRepository; unitOfWork: UnitOfWork },
  ) {}

  recent(limit = 100): IssueListRow[] {
    const { tracking, jobs, unitOfWork } = this.deps;
    return unitOfWork.run(() => {
      const issues = tracking.listRecentIssues(limit);
      const titles = new Map(
        issues.flatMap((i) => {
          const title = tracking.listContents(i.id).find((c) => c.id === titleContentId(i.id));
          return title ? [[i.id, title] as const] : [];
        }),
      );
      const translations = new Map(jobs.listTranslations([...titles.values()].map((t) => t.id)).map((t) => [t.contentId, t]));
      return issues.map((i) => {
        const title = titles.get(i.id);
        const translation = title ? translations.get(title.id) : undefined;
        return {
          id: i.id,
          repo: i.repo,
          number: i.number,
          closed: i.closed,
          ghUpdatedAt: i.ghUpdatedAt,
          titleSource: title?.text ?? "",
          titleTranslation: translation && title ? { text: translation.text, stale: translation.sourceHash !== title.hash } : null,
        };
      });
    });
  }
}
