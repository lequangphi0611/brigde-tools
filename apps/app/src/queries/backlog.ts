import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import { titleContentId, type Content } from "../contexts/tracking/domain/content.ts";
import type { TrackedProject } from "../contexts/tracking/domain/issue.ts";
import type { TranslationJobRepository } from "../contexts/translation/application/translation-job-repository.port.ts";
import { matchIssueSearch, parseIssueSearch } from "./issue-search.ts";
import type { UnitOfWork } from "../shared/ports/unit-of-work.port.ts";
import type { ViewerId } from "../shared/viewer.ts";
import { resolveViewingProject } from "../contexts/tracking/domain/viewing-project.ts";

/** Số dòng tối đa trả về sau lọc (023); `total` vẫn là số dòng sau lọc. */
export const BACKLOG_LIMIT = 1000;

export type BacklogState = "open" | "closed" | "all";

export interface BacklogProjectInfo {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
  /** Số issue chưa đọc (định nghĩa như chuông, 006b) đang nằm trên board của project này (048). */
  readonly unreadCount: number;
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
  /** Từ khoá đã cắt khoảng trắng (010); có `q` thì `counts` và `total` tính sau tìm. */
  readonly filter: { readonly q: string | null };
}

const info = (p: TrackedProject, unread: ReadonlyMap<string, number> = new Map()): BacklogProjectInfo => ({
  seq: p.seq, title: p.title, owner: p.owner, ownerType: p.ownerType, number: p.number, unreadCount: unread.get(p.id) ?? 0,
});

/**
 * Read model (ADR-0013) cho `/backlog` (023): mọi issue đang nằm trên một board (`on_board = 1`) của project đang theo dõi,
 * ghép thẻ issue, tiêu đề đã tải và bản dịch tiêu đề. Chỉ đọc, trong một `UnitOfWork`.
 */
export class BacklogQuery {
  constructor(private readonly deps: { tracking: TrackingRepository; jobs: TranslationJobRepository; unitOfWork: UnitOfWork }) {}

  get(input: { viewer: ViewerId; project?: number; state?: BacklogState; q?: string }): BacklogView {
    const { tracking, jobs, unitOfWork } = this.deps;
    const state = input.state ?? "open";
    const q = input.q?.trim() ? input.q.trim() : null;
    const search = q === null ? null : parseIssueSearch(q);
    return unitOfWork.run((): BacklogView => {
      const active = tracking.listProjects();
      const unreadByProject = tracking.countUnreadByProject();
      const projects = active.map((p) => info(p, unreadByProject));
      const selected = input.project === undefined ? resolveViewingProject(tracking.getViewingProject(input.viewer), active) : active.find((p) => p.seq === input.project);
      if (!selected) return { projects, project: null, state, counts: { open: 0, closed: 0 }, total: 0, rows: [], filter: { q } };

      const onBoardRows = tracking.listOnBoard(selected.id);
      const titlesOf = (ids: readonly string[]) =>
        new Map(
          tracking
            .listTitles(ids)
            .filter((c) => c.id === titleContentId(c.issueId))
            .map((c) => [c.issueId, c] as const),
        );
      const translationsOf = (titles: Map<string, { id: string }>) =>
        new Map(jobs.listTranslations([...titles.values()].map((t) => t.id)).map((t) => [t.contentId, t]));

      // Tìm (010): đọc title + bản dịch của mọi issue đã tải trên board trước khi lọc trạng thái và cắt trần.
      let titles = new Map<string, Content>();
      let translations = translationsOf(titles);
      let all = onBoardRows.map((r) => ({ r, byNumber: false }));
      if (search) {
        titles = titlesOf(onBoardRows.filter((r) => r.issue.contentsLoaded).map((r) => r.issue.id));
        translations = translationsOf(titles);
        all = [];
        for (const r of onBoardRows) {
          const { issue, card } = r;
          const title = issue.contentsLoaded ? titles.get(issue.id) : undefined;
          const translation = title ? translations.get(title.id) : undefined;
          const source = title?.text ?? card?.title;
          const found = matchIssueSearch(search, {
            repo: issue.contentsLoaded ? issue.repo : (card?.repo ?? null),
            number: issue.contentsLoaded ? issue.number : (card?.number ?? null),
            titles: [source, translation?.text].filter((t): t is string => t !== undefined),
          });
          if (found.matched) all.push({ r, byNumber: found.byNumber });
        }
      }

      const counts = { open: all.filter((x) => !x.r.closedOnBoard).length, closed: all.filter((x) => x.r.closedOnBoard).length };
      const filtered = all
        .filter((x) => (state === "all" ? true : state === "closed" ? x.r.closedOnBoard : !x.r.closedOnBoard))
        .map((x) => ({ r: x.r, byNumber: x.byNumber, updatedAt: x.r.card?.ghUpdatedAt ?? x.r.issue.ghUpdatedAt }))
        .sort((a, b) => Number(b.byNumber) - Number(a.byNumber) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || (a.r.issue.id < b.r.issue.id ? -1 : a.r.issue.id > b.r.issue.id ? 1 : 0));
      const shown = filtered.slice(0, BACKLOG_LIMIT);

      if (!search) {
        titles = titlesOf(shown.filter((x) => x.r.issue.contentsLoaded).map((x) => x.r.issue.id));
        translations = translationsOf(titles);
      }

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
      return { projects, project: { ...info(selected, unreadByProject), lastPolledAt: selected.lastPolledAt }, state, counts, total: filtered.length, rows, filter: { q } };
    });
  }
}
