import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import { titleContentId } from "../contexts/tracking/domain/content.ts";
import { unreadAt } from "../contexts/tracking/domain/read-state.ts";
import type { TranslationJobRepository } from "../contexts/translation/application/translation-job-repository.port.ts";
import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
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
  /** `lastTranslatedAt ?? unreadSince`. */
  readonly at: string;
}

/** DTO của chuông (006b). `GET /api/unread` trả đúng hình này. */
export interface UnreadView {
  readonly count: number;
  readonly items: readonly UnreadItem[];
  /** Giờ `Clock` lúc đọc: mốc `upTo` cho "Đánh dấu tất cả đã đọc". */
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

  /** Chuông của `viewer` (103: read state theo người xem). Lọc theo phạm vi project là bước 5 của 103 (route còn `adminOnly`). */
  get(input: { viewer: ViewerId }, limit = UNREAD_ITEMS_LIMIT): UnreadView {
    const { tracking, jobs, unitOfWork, clock } = this.deps;
    return unitOfWork.run(() => {
      const asOf = clock.now().toISOString();
      const all = tracking.listUnread(input.viewer);
      const count = all.length;
      const unread = all.slice(0, Math.max(0, limit));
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
          projectTitle: projectTitle(issue.projectId),
          at: unreadAt(readState) ?? asOf,
        };
      });
      return { count, items, asOf };
    });
  }
}
