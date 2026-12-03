import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import { titleContentId } from "../contexts/tracking/domain/content.ts";
import type { TrackedProject } from "../contexts/tracking/domain/issue.ts";
import type { TranslationJobRepository } from "../contexts/translation/application/translation-job-repository.port.ts";
import type { UnitOfWork } from "../shared/ports/unit-of-work.port.ts";

/** Số dòng tối đa trả về sau lọc (023); `total` vẫn là số dòng sau lọc. */
export const BACKLOG_LIMIT = 1000;

export type BacklogState = "open" | "closed" | "all";

export interface BacklogProjectInfo {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
}

export interface BacklogRow {
  readonly id: string;
  readonly repo: string | null;
  readonly number: number | null;
  readonly url: string | null;
  readonly titleSource: string | null;
  readonly titleTranslation: { readonly text: string; readonly stale: boolean } | null;
  readonly updatedAt: string;
  /** Đóng trên board này (`ProjectIssue.closed`), không phải đóng hiệu lực. */
  readonly closedOnBoard: boolean;
  readonly contentsLoaded: boolean;
  readonly listening: boolean;
}

/** DTO `GET /api/backlog` (023). */
export interface BacklogView {
  readonly projects: readonly BacklogProjectInfo[];
  readonly project: (BacklogProjectInfo & { readonly lastPolledAt: string | null }) | null;
  readonly state: BacklogState;
  readonly counts: { readonly open: number; readonly closed: number };
  readonly total: number;
  readonly rows: readonly BacklogRow[];
}

const info = (p: TrackedProject): BacklogProjectInfo => ({ seq: p.seq, title: p.title, owner: p.owner, ownerType: p.ownerType, number: p.number });

/**
 * Read model (ADR-0013) cho `/backlog` (023): mọi issue đang nằm trên một board (`on_board = 1`) của project đang theo dõi,
 * ghép thẻ issue, tiêu đề đã tải và bản dịch tiêu đề. Chỉ đọc, trong một `UnitOfWork`.
 */
export class BacklogQuery {
  constructor(private readonly deps: { tracking: TrackingRepository; jobs: TranslationJobRepository; unitOfWork: UnitOfWork }) {}

  get(input: { project?: number; state?: BacklogState } = {}): BacklogView {
    const { tracking, jobs, unitOfWork } = this.deps;
    const state = input.state ?? "open";
    return unitOfWork.run((): BacklogView => {
      const active = tracking.listProjects();
      const projects = active.map(info);
      const selected = input.project === undefined ? active[0] : active.find((p) => p.seq === input.project);
      if (!selected) return { projects, project: null, state, counts: { open: 0, closed: 0 }, total: 0, rows: [] };

      const all = tracking.listOnBoard(selected.id);
      const counts = { open: all.filter((r) => !r.closedOnBoard).length, closed: all.filter((r) => r.closedOnBoard).length };
      const filtered = all
        .filter((r) => (state === "all" ? true : state === "closed" ? r.closedOnBoard : !r.closedOnBoard))
        .map((r) => ({ r, updatedAt: r.card?.ghUpdatedAt ?? r.issue.ghUpdatedAt }))
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || (a.r.issue.id < b.r.issue.id ? -1 : a.r.issue.id > b.r.issue.id ? 1 : 0));
      const shown = filtered.slice(0, BACKLOG_LIMIT);

      const loadedIds = shown.filter((x) => x.r.issue.contentsLoaded).map((x) => x.r.issue.id);
      const titles = new Map(
        tracking
          .listTitles(loadedIds)
          .filter((c) => c.id === titleContentId(c.issueId))
          .map((c) => [c.issueId, c] as const),
      );
      const translations = new Map(jobs.listTranslations([...titles.values()].map((t) => t.id)).map((t) => [t.contentId, t]));

      const rows = shown.map(({ r, updatedAt }): BacklogRow => {
        const { issue, card } = r;
        const title = issue.contentsLoaded ? titles.get(issue.id) : undefined;
        const translation = title ? translations.get(title.id) : undefined;
        const loaded = issue.contentsLoaded;
        return {
          id: issue.id,
          repo: loaded ? issue.repo : (card?.repo ?? null),
          number: loaded ? issue.number : (card?.number ?? null),
          url: loaded ? issue.url : (card?.url ?? null),
          titleSource: title?.text ?? card?.title ?? null,
          titleTranslation: translation && title ? { text: translation.text, stale: translation.sourceHash !== title.hash } : null,
          updatedAt,
          closedOnBoard: r.closedOnBoard,
          contentsLoaded: loaded,
          listening: issue.listening !== false,
        };
      });
      return { projects, project: { ...info(selected), lastPolledAt: selected.lastPolledAt }, state, counts, total: filtered.length, rows };
    });
  }
}
