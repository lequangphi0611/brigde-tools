import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import type { ContentKind } from "../contexts/tracking/domain/content.ts";
import { isUnread, READ_STATE_READ } from "../contexts/tracking/domain/read-state.ts";
import type { TranslationJobRepository } from "../contexts/translation/application/translation-job-repository.port.ts";
import { translateNowSelection } from "../contexts/translation/domain/translate-now-selection.ts";
import { contentTranslationStatus, type ContentJobView, type ContentTranslationView } from "../contexts/translation/domain/content-translation-status.ts";
import type { UnitOfWork } from "../shared/ports/unit-of-work.port.ts";

/** DTO của trang issue (008). Không phải kiểu domain; JSON của `GET /api/issues/:id` đúng hình này. */
export interface IssuePageView {
  readonly issue: {
    readonly id: string;
    readonly projectId: string;
    readonly repo: string | null;
    readonly number: number | null;
    readonly url: string | null;
    readonly closed: boolean;
    readonly contentsLoaded: boolean;
    readonly ghUpdatedAt: string;
  };
  readonly contents: readonly IssuePageContent[];
  /** Số nội dung "Dịch ngay" sẽ đưa vào hàng đợi (011, `translateNowSelection`); 0 khi issue chỉ có mốc. */
  readonly translateNow: { readonly count: number };
  /** Đã đọc / chưa đọc (006b): `lastTranslatedAt` là mốc `upTo` khi UI gửi đánh dấu đã đọc. */
  readonly read: { readonly unread: boolean; readonly lastTranslatedAt: string | null };
}

export interface IssuePageContent {
  readonly id: string;
  readonly kind: ContentKind;
  readonly author: string | null;
  readonly ghCreatedAt: string | null;
  readonly ghUpdatedAt: string;
  readonly source: string;
  readonly translation: ContentTranslationView | null;
  readonly job: ContentJobView | null;
}

const KIND_ORDER: Record<ContentKind, number> = { title: 0, body: 1, comment: 2 };
const byId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Read model (ADR-0013): ghép nội dung gốc (Tracking) với bản dịch + job (Translation) theo `ContentId`.
 * Chỉ đọc, trong một `UnitOfWork.run` để các câu đọc cùng một snapshot.
 */
export class IssuePageQuery {
  constructor(
    private readonly deps: { tracking: TrackingRepository; jobs: TranslationJobRepository; unitOfWork: UnitOfWork },
  ) {}

  get(issueId: string): IssuePageView | undefined {
    const { tracking, jobs, unitOfWork } = this.deps;
    return unitOfWork.run(() => {
      const issue = tracking.getIssue(issueId);
      if (!issue) return undefined;
      const head = {
        id: issue.id,
        projectId: issue.projectId,
        repo: issue.repo,
        number: issue.number,
        url: issue.url,
        closed: issue.closed,
        contentsLoaded: issue.contentsLoaded,
        ghUpdatedAt: issue.ghUpdatedAt,
      };
      const readState = tracking.getReadState(issueId) ?? READ_STATE_READ;
      const read = { unread: isUnread(readState), lastTranslatedAt: readState.lastTranslatedAt };
      if (!issue.contentsLoaded) return { issue: head, contents: [], translateNow: { count: 0 }, read };
      const translations = new Map(jobs.listTranslationsForIssue(issueId).map((t) => [t.contentId, t]));
      const issueJobs = jobs.listJobsForIssue(issueId);
      const stored = tracking.listContents(issueId);
      const count = translateNowSelection(
        stored.map((c) => ({ contentId: c.id, hash: c.hash, text: c.text })),
        [...translations.values()],
        issueJobs,
      ).length;
      const contents = stored
        .sort(
          (a, b) =>
            KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
            (Date.parse(a.ghCreatedAt ?? "") || 0) - (Date.parse(b.ghCreatedAt ?? "") || 0) ||
            byId(a.id, b.id),
        )
        .map((c): IssuePageContent => {
          const status = contentTranslationStatus({ contentId: c.id, hash: c.hash }, translations.get(c.id), issueJobs);
          return {
            id: c.id,
            kind: c.kind,
            author: c.author,
            ghCreatedAt: c.ghCreatedAt,
            ghUpdatedAt: c.ghUpdatedAt,
            source: c.text,
            translation: status.translation,
            job: status.job,
          };
        });
      return { issue: head, contents, translateNow: { count }, read };
    });
  }
}
