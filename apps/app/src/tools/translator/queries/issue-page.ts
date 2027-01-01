import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import type { ContentKind } from "../contexts/tracking/domain/content.ts";
import { hasCleanedContents, isListening } from "../contexts/tracking/domain/issue.ts";
import type { QueuePauseStore } from "../contexts/translation/application/queue-pause-store.port.ts";
import { isUnread, READ_STATE_READ } from "../contexts/tracking/domain/read-state.ts";
import type { TranslationJobRepository } from "../contexts/translation/application/translation-job-repository.port.ts";
import { translateNowSelection } from "../contexts/translation/domain/translate-now-selection.ts";
import { isKeyErrorCode, type JobKeyErrorCode, type TranslationJob } from "../contexts/translation/domain/translation-job.ts";
import { contentTranslationStatus, type ContentJobView, type ContentTranslationView } from "../contexts/translation/domain/content-translation-status.ts";
import type { ProjectScope } from "../../../shared/project-scope.ts";
import { isIssueInScope, scopedBoardOf } from "../contexts/tracking/domain/issue-scope.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import type { ViewerId } from "../../../shared/viewer.ts";
import { relevanceReasonsOf } from "../contexts/tracking/application/relevant-issues.ts";
import { interestOn, type RelevanceReason } from "../contexts/tracking/domain/relevance.ts";
import type { IssueBoard, StoredIssue } from "../contexts/tracking/domain/issue.ts";

/**
 * Nút Quan tâm của người xem trên trang issue (106 D-4): `on` = đang Quan tâm (`interestOn`, không xét `assigned`); `reasons` = lý do
 * liên quan (109) để UI biết issue đang assign. `null` khi người xem chưa khớp GitHub login hoặc issue chỉ có mốc.
 */
export interface IssueInterestView {
  readonly on: boolean;
  readonly reasons: readonly RelevanceReason[];
}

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
    /** (018) Không board nào đang quét issue này từ lúc nào: nội dung có thể đã cũ. `null`: đang được quét, hoặc không nằm trên board nào. */
    readonly notScannedSince: string | null;
    /** (230) App đã dọn nội dung và comment lúc này, chỉ còn title; `null`: còn đủ. Tải lại bằng `POST /api/issues/:id/load`. */
    readonly contentsCleanedAt: string | null;
  };
  readonly contents: readonly IssuePageContent[];
  /**
   * Số nội dung "Dịch ngay" sẽ đưa vào hàng đợi (011, `translateNowSelection`); 0 khi issue chỉ có mốc. (116, D-7) `requesterKeyProblem`
   * khác null chỉ khi người xem là người yêu cầu của job `failed` của issue vì lỗi key (Notice riêng cho người yêu cầu).
   */
  readonly translateNow: { readonly count: number; readonly requesterKeyProblem: { readonly reason: JobKeyErrorCode } | null };
  /** Đã đọc / chưa đọc (006b): `lastTranslatedAt` là mốc `upTo` khi UI gửi đánh dấu đã đọc. */
  readonly read: { readonly unread: boolean; readonly lastTranslatedAt: string | null };
  /** Hàng đợi dịch (006b): `paused` toàn cục; `waiting` = issue có job đang chờ (`queued`) trong hàng đợi. */
  readonly queue: { readonly paused: boolean; readonly waiting: boolean };
  /** Quan tâm (106): `null` khi chưa khớp GitHub login (`relevantTo = null`) hoặc issue chỉ có mốc (không có nút). */
  readonly interest: IssueInterestView | null;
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

/** (116, D-7) Lỗi key của job `failed` của issue mà người xem là người yêu cầu; không có → null. */
function requesterKeyProblemOf(issueJobs: readonly TranslationJob[], viewerUserId: number | null): { readonly reason: JobKeyErrorCode } | null {
  if (viewerUserId === null) return null;
  const failed = issueJobs.find((j) => j.status === "failed" && j.requester?.userId === viewerUserId && isKeyErrorCode(j.lastError));
  return failed && isKeyErrorCode(failed.lastError) ? { reason: failed.lastError } : null;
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

  /**
   * `relevantTo` (106): login GitHub đã khớp của người xem → DTO có `interest`; `null`/vắng (chưa khớp) → `interest = null`.
   * `viewerUserId` (116): id tài khoản của người xem, để so với người yêu cầu job (`requesterKeyProblem`); `null`/vắng → luôn null.
   */
  get(issueId: string, scope: ProjectScope, viewer: ViewerId, relevantTo: string | null = null, viewerUserId: number | null = null): IssuePageView | undefined {
    const { tracking, jobs, pause, unitOfWork } = this.deps;
    return unitOfWork.run(() => {
      const found = this.findInScope(issueId, scope);
      if (!found) return undefined;
      const { issue, boards } = found;
      // Member: id board trong phạm vi có seq nhỏ nhất mà issue đang nằm (không lộ project gốc ngoài phạm vi).
      const projectId = scopedBoardOf(boards, scope)?.projectId ?? issue.projectId;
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
        notScannedSince: this.notScannedSince(issueId),
        contentsCleanedAt: hasCleanedContents(issue) ? issue.contentsCleanedAt! : null,
      };
      const readState = tracking.getReadState(viewer, issueId) ?? READ_STATE_READ;
      const read = { unread: isUnread(readState), lastTranslatedAt: readState.lastTranslatedAt };
      const paused = pause.isPaused();
      if (!issue.contentsLoaded) return { issue: head, contents: [], translateNow: { count: 0, requesterKeyProblem: null }, read, queue: { paused, waiting: false }, interest: null };
      const interest = this.interestViewOf(issue, viewer, relevantTo);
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
      const translateNow = { count, requesterKeyProblem: requesterKeyProblemOf(issueJobs, viewerUserId) };
      return { issue: head, contents, translateNow, read, queue: { paused, waiting: issueJobs.some((j) => j.status === "queued" && !j.held) }, interest };
    });
  }

  /**
   * Chỉ phần `interest` của trang issue (106, trả về sau `PUT /api/issues/:id/interest`): `undefined` khi issue không có hoặc ngoài
   * phạm vi; còn lại `{ interest }` như `get`. Một `UnitOfWork.run`.
   */
  getInterest(issueId: string, scope: ProjectScope, viewer: ViewerId, relevantTo: string | null): { readonly interest: IssueInterestView | null } | undefined {
    return this.deps.unitOfWork.run(() => {
      const found = this.findInScope(issueId, scope);
      if (!found) return undefined;
      return { interest: found.issue.contentsLoaded ? this.interestViewOf(found.issue, viewer, relevantTo) : null };
    });
  }

  private notScannedSince(issueId: string): string | null {
    const { tracking } = this.deps;
    const boards = tracking.listBoardsOf([issueId]).filter((b) => b.projectActive && b.onBoard);
    if (boards.some((b) => b.projectScanned)) return null;
    // Board tạm dừng sau cùng là board quét issue này lần cuối.
    return boards.flatMap((b) => tracking.getProject(b.projectId)?.scan.pausedAt ?? []).reduce<string | null>((a, b) => (a === null || b > a ? b : a), null);
  }

  private findInScope(issueId: string, scope: ProjectScope): { issue: StoredIssue; boards: IssueBoard[] } | undefined {
    const { tracking } = this.deps;
    const issue = tracking.getIssue(issueId);
    if (!issue) return undefined;
    const boards = scope.kind === "all" ? [] : tracking.listBoardsOf([issueId]);
    if (!isIssueInScope(boards, scope)) return undefined;
    return { issue, boards };
  }

  private interestViewOf(issue: StoredIssue, viewer: ViewerId, relevantTo: string | null): IssueInterestView | null {
    const reasons = relevanceReasonsOf(this.deps.tracking, viewer, [issue], relevantTo)?.get(issue.id);
    return reasons === undefined ? null : { on: interestOn(reasons), reasons };
  }
}
