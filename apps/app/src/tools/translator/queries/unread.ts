import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import { titleContentId } from "../contexts/tracking/domain/content.ts";
import type { IssueBoard } from "../contexts/tracking/domain/issue.ts";
import { isIssueInScope, scopedBoardOf } from "../contexts/tracking/domain/issue-scope.ts";
import { unreadAt } from "../contexts/tracking/domain/read-state.ts";
import { keepRelevant, relevanceReasonsOf } from "../contexts/tracking/application/relevant-issues.ts";
import type { RelevanceReason } from "../contexts/tracking/domain/relevance.ts";
import type { TranslationJobRepository } from "../contexts/translation/application/translation-job-repository.port.ts";
import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import type { ProjectScope } from "../../../shared/project-scope.ts";
import type { ViewerId } from "../../../shared/viewer.ts";

/** Số mục tối đa trong dropdown chuông. */
export const UNREAD_ITEMS_LIMIT = 20;

export interface UnreadItem {
  readonly id: string;
  readonly repo: string | null;
  readonly number: number | null;
  readonly titleSource: string;
  readonly titleTranslation: { readonly text: string; readonly stale: boolean } | null;
  readonly projectTitle: string | null;
  /** `unreadAt`: `later(lastTranslatedAt, assignedAt) ?? unreadSince` (105). */
  readonly at: string;
  /**
   * Lý do liên quan với người xem (109 D-2), thứ tự ưu tiên `assigned` > `mentioned` > `commented` > `interested` (lý do chính đứng đầu).
   * `null` khi người xem chưa khớp GitHub login (`relevantTo = null`); đã khớp → mảng không rỗng.
   */
  readonly reasons: readonly RelevanceReason[] | null;
}

/** DTO của chuông (006b). `GET /api/unread` trả đúng hình này. */
export interface UnreadView {
  readonly count: number;
  readonly items: readonly UnreadItem[];
  /**
   * Mốc `upTo` cho "Đánh dấu tất cả đã đọc": giờ `Clock` lúc đọc, hoặc `lastTranslatedAt`/`assignedAt` (105) mới nhất trong các issue
   * đang đếm nếu mốc đó muộn hơn (mốc tăng ngặt +1 ms của `lastTranslatedAtOnReady` có thể vượt giờ `Clock`; bản dịch đó đã nằm trong snapshot).
   */
  readonly asOf: string;
}

/**
 * Read model (ADR-0013): issue chưa đọc (Tracking) + tên project + bản dịch title (Translation). Chỉ đọc,
 * một `UnitOfWork.run` để `count`, `items` và `asOf` cùng snapshot.
 */
export class UnreadQuery {
  constructor(
    private readonly deps: { tracking: TrackingRepository; jobs: TranslationJobRepository; unitOfWork: UnitOfWork; clock: Clock },
  ) {}

  /**
   * Chuông của `viewer` (103: read state theo người xem) trong phạm vi project (031): `all` đếm mọi issue chưa đọc như 006b
   * (kể cả đã rời board), tên project là project gốc; `only` chỉ issue trong phạm vi, tên project là board trong phạm vi
   * (`scopedBoardOf`, không lộ project gốc ngoài phạm vi). Không có board xem được → rỗng.
   * `relevantTo` (105, D-6): login GitHub đã khớp của người xem → chỉ issue liên quan; `null`/vắng (chưa khớp) → như 104.
   */
  get(input: { viewer: ViewerId; scope: ProjectScope; relevantTo?: string | null }, limit = UNREAD_ITEMS_LIMIT): UnreadView {
    const { tracking, jobs, unitOfWork, clock } = this.deps;
    const { viewer, scope } = input;
    const relevantTo = input.relevantTo ?? null;
    return unitOfWork.run(() => {
      const now = clock.now().toISOString();
      if (scope.kind === "only" && scope.projectIds.size === 0) return { count: 0, items: [], asOf: now };
      const candidates = tracking.listUnread(viewer);
      const boards = new Map<string, IssueBoard[]>();
      if (scope.kind === "only") for (const b of tracking.listBoardsOf(candidates.map((u) => u.issue.id))) boards.set(b.issueId, [...(boards.get(b.issueId) ?? []), b]);
      const boardsOf = (issueId: string): readonly IssueBoard[] => boards.get(issueId) ?? [];
      const inScope = scope.kind === "all" ? candidates : candidates.filter((u) => isIssueInScope(boardsOf(u.issue.id), scope));
      const all = keepRelevant(tracking, viewer, inScope, relevantTo);
      const projectIdOf = (issue: { id: string; projectId: string }): string =>
        scope.kind === "all" ? issue.projectId : (scopedBoardOf(boardsOf(issue.id), scope)?.projectId ?? issue.projectId);
      const count = all.length;
      const asOf = all.reduce((m, u) => {
        for (const t of [u.readState.lastTranslatedAt, u.readState.assignedAt]) if (t !== null && Date.parse(t) > Date.parse(m)) m = t;
        return m;
      }, now);
      const unread = all.slice(0, Math.max(0, limit));
      const reasons = relevanceReasonsOf(
        tracking,
        viewer,
        unread.map((u) => u.issue),
        relevantTo,
      );
      const titles = new Map(
        tracking
          .listTitles(unread.map((u) => u.issue.id))
          .filter((c) => c.id === titleContentId(c.issueId))
          .map((c) => [c.issueId, c] as const),
      );
      const translations = new Map(jobs.listTranslations([...titles.values()].map((t) => t.id)).map((t) => [t.contentId, t]));
      const projectTitles = new Map<string, string | null>();
      const projectTitle = (id: string): string | null => {
        if (!projectTitles.has(id)) projectTitles.set(id, tracking.getProject(id)?.title ?? null);
        return projectTitles.get(id) ?? null;
      };
      const items = unread.map(({ issue, readState }): UnreadItem => {
        const title = titles.get(issue.id);
        const translation = title ? translations.get(title.id) : undefined;
        return {
          id: issue.id,
          repo: issue.repo,
          number: issue.number,
          titleSource: title?.text ?? "",
          titleTranslation: translation && title ? { text: translation.text, stale: translation.sourceHash !== title.hash } : null,
          projectTitle: projectTitle(projectIdOf(issue)),
          at: unreadAt(readState) ?? now,
          reasons: reasons === null ? null : (reasons.get(issue.id) ?? []),
        };
      });
      return { count, items, asOf };
    });
  }
}
