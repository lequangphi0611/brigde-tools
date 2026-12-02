import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import { titleContentId } from "../contexts/tracking/domain/content.ts";
import { isUnread, READ_STATE_READ } from "../contexts/tracking/domain/read-state.ts";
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
  /** Chưa đọc (006b). */
  readonly unread: boolean;
  /** Mốc bản dịch mới nhất; UI gửi làm `upTo` khi đánh dấu đã đọc dòng này (006b). */
  readonly lastTranslatedAt: string | null;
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
        tracking
          .listTitles(issues.map((i) => i.id))
          .filter((c) => c.id === titleContentId(c.issueId))
          .map((c) => [c.issueId, c] as const),
      );
      const readStates = tracking.listReadStates(issues.map((i) => i.id));
      const translations = new Map(jobs.listTranslations([...titles.values()].map((t) => t.id)).map((t) => [t.contentId, t]));
      return issues.map((i) => {
        const title = titles.get(i.id);
        const translation = title ? translations.get(title.id) : undefined;
        const readState = readStates.get(i.id);
        return {
          id: i.id,
          repo: i.repo,
          number: i.number,
          closed: i.closed,
          ghUpdatedAt: i.ghUpdatedAt,
          titleSource: title?.text ?? "",
          titleTranslation: translation && title ? { text: translation.text, stale: translation.sourceHash !== title.hash } : null,
          unread: isUnread(readState ?? READ_STATE_READ),
          lastTranslatedAt: readState?.lastTranslatedAt ?? null,
        };
      });
    });
  }
}
