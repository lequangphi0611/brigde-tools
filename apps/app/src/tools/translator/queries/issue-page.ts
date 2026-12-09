import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import type { ContentKind } from "../contexts/tracking/domain/content.ts";
import { isListening } from "../contexts/tracking/domain/issue.ts";
import type { QueuePauseStore } from "../contexts/translation/application/queue-pause-store.port.ts";
import { isUnread, READ_STATE_READ } from "../contexts/tracking/domain/read-state.ts";
import type { TranslationJobRepository } from "../contexts/translation/application/translation-job-repository.port.ts";
import { translateNowSelection } from "../contexts/translation/domain/translate-now-selection.ts";
import { contentTranslationStatus, type ContentJobView, type ContentTranslationView } from "../contexts/translation/domain/content-translation-status.ts";
import type { ProjectScope } from "../../../shared/project-scope.ts";
import { inScope } from "../../../shared/project-scope.ts";
import { isIssueInScope } from "../contexts/tracking/domain/issue-scope.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";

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
    /** Issue đang được theo dõi (006b); `false` sau khi huỷ dịch, tới khi "Theo dõi lại". */
    readonly listening: boolean;
  };
  readonly contents: readonly IssuePageContent[];
  /** Số nội dung "Dịch ngay" sẽ đưa vào hàng đợi (011, `translateNowSelection`); 0 khi issue chỉ có mốc. */
  readonly translateNow: { readonly count: number };
  /** Đã đọc / chưa đọc (006b): `lastTranslatedAt` là mốc `upTo` khi UI gửi đánh dấu đã đọc. */
  readonly read: { readonly unread: boolean; readonly lastTranslatedAt: string | null };
  /** Hàng đợi dịch (006b): `paused` toàn cục; `waiting` = issue có job đang chờ (`queued`) trong hàng đợi. */
  readonly queue: { readonly paused: boolean; readonly waiting: boolean };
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
    private readonly deps: { tracking: TrackingRepository; jobs: TranslationJobRepository; pause: QueuePauseStore; unitOfWork: UnitOfWork },
  ) {}

  get(issueId: string, scope: ProjectScope): IssuePageView | undefined {
    const { tracking, jobs, pause, unitOfWork } = this.deps;
    return unitOfWork.run(() => {
      const issue = tracking.getIssue(issueId);
      if (!issue) return undefined;
      const boards = scope.kind === "all" ? [] : tracking.listBoardsOf([issueId]);
      if (!isIssueInScope(boards, scope)) return undefined;
      // Member: id board trong phạm vi có seq nhỏ nhất mà issue đang nằm (không lộ project gốc ngoài phạm vi).
      let projectId = issue.projectId;
      if (scope.kind !== "all") {
        const seqOf = new Map(tracking.listProjects().map((p) => [p.id, p.seq] as const));
        const mine = boards.filter((b) => b.onBoard && b.projectActive && inScope(scope, b.projectId)).sort((a, b) => (seqOf.get(a.projectId) ?? 0) - (seqOf.get(b.projectId) ?? 0));
        projectId = mine[0]?.projectId ?? projectId;
      }
      const head = {
        id: issue.id,
        projectId,
        repo: issue.repo,
        number: issue.number,
        url: issue.url,
        closed: issue.closed,
        contentsLoaded: issue.contentsLoaded,
        ghUpdatedAt: issue.ghUpdatedAt,
        listening: isListening(issue),
      };
      const readState = tracking.getReadState(issueId) ?? READ_STATE_READ;
      const read = scope.kind === "all" ? { unread: isUnread(readState), lastTranslatedAt: readState.lastTranslatedAt } : { unread: false, lastTranslatedAt: null };
      const paused = pause.isPaused();
      if (!issue.contentsLoaded) return { issue: head, contents: [], translateNow: { count: 0 }, read, queue: { paused, waiting: false } };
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
      return { issue: head, contents, translateNow: { count }, read, queue: { paused, waiting: issueJobs.some((j) => j.status === "queued") } };
    });
  }
}
