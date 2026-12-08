import type { TrackingRepository } from "../tools/translator/contexts/tracking/application/tracking-repository.port.ts";
import { titleContentId } from "../tools/translator/contexts/tracking/domain/content.ts";
import { unreadAt } from "../tools/translator/contexts/tracking/domain/read-state.ts";
import type { TranslationJobRepository } from "../tools/translator/contexts/translation/application/translation-job-repository.port.ts";
import type { Clock } from "../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../shared/ports/unit-of-work.port.ts";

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

  get(limit = UNREAD_ITEMS_LIMIT): UnreadView {
    const { tracking, jobs, unitOfWork, clock } = this.deps;
    return unitOfWork.run(() => {
      const asOf = clock.now().toISOString();
      const count = tracking.countUnread();
      const unread = tracking.listUnread(limit);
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
