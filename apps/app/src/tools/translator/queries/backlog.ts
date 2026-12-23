import { projectInfo, type ProjectInfo } from "./project-info.ts";
import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import { titleContentId, type Content } from "../contexts/tracking/domain/content.ts";
import type { TranslationJobRepository } from "../contexts/translation/application/translation-job-repository.port.ts";
import { matchIssueSearch, parseIssueSearch } from "./issue-search.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import type { ViewerId } from "../../../shared/viewer.ts";
import type { ProjectScope } from "../../../shared/project-scope.ts";
import { resolveViewingProject, viewableProjects } from "../contexts/tracking/domain/viewing-project.ts";
import { isUnassigned, knownAssignees } from "../contexts/tracking/domain/assignee-change.ts";
import type { OnBoardIssue } from "../contexts/tracking/domain/issue.ts";

/** Số dòng tối đa trả về sau lọc (023); `total` vẫn là số dòng sau lọc. */
export const BACKLOG_LIMIT = 1000;

export type BacklogState = "open" | "closed" | "all";

/** 134: chế độ "Việc có thể nhận" = đang mở + chưa assign ai + Status thuộc tập "có thể nhận" đã lưu của người xem cho board. */
export type BacklogMode = "claimable";

/** 134: một chip Status: tên option + số dòng sau tìm, chưa assign ai, trạng thái (không tính lọc Status). */
export interface BacklogStatusOption {
  readonly name: string;
  readonly count: number;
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
  /** 134: Status trên board này; `null` = không có. */
  readonly status: string | null;
  /** 134: người được assign đã biết (`knownAssignees`); `null` = không biết. */
  readonly assignees: readonly string[] | null;
}

/** DTO `GET /api/backlog` (023). */
export interface BacklogView {
  readonly projects: readonly ProjectInfo[];
  /** (120a, D-7) `addedByMe`: người xem là người thêm board (`addedBy.userId`); board `config`/không ghi người thêm → `false`. */
  readonly project: (ProjectInfo & { readonly lastPolledAt: string | null; readonly addedByMe: boolean }) | null;
  readonly state: BacklogState;
  readonly counts: { readonly open: number; readonly closed: number };
  readonly total: number;
  readonly rows: readonly BacklogRow[];
  /**
   * Bộ lọc hiệu lực: từ khoá đã cắt khoảng trắng (010); (134) `statuses`, `unassigned`, `view`. `view = "claimable"` thì `statuses` là
   * tập đã lưu và `unassigned = true`. `counts` và `total` tính sau tìm + Status + chưa assign ai.
   */
  readonly filter: { readonly q: string | null; readonly statuses: readonly string[]; readonly unassigned: boolean; readonly view: BacklogMode | null };
  /** 134: mọi Status của dòng trên board (mọi trạng thái, trước tìm) hợp với tập đã lưu, sắp theo tên. */
  readonly statusOptions: readonly BacklogStatusOption[];
  /** 134: tập Status "có thể nhận" của người xem cho board (thứ tự đã lưu); `[]` = chưa chọn. */
  readonly claimableStatuses: readonly string[];
}

/**
 * Read model (ADR-0013) cho `/backlog` (023): mọi issue đang nằm trên một board (`on_board = 1`) của project đang theo dõi,
 * ghép thẻ issue, tiêu đề đã tải và bản dịch tiêu đề. Chỉ đọc, trong một `UnitOfWork`.
 */
export class BacklogQuery {
  constructor(private readonly deps: { tracking: TrackingRepository; jobs: TranslationJobRepository; unitOfWork: UnitOfWork }) {}

  /** `viewerUserId` (120a): id tài khoản của người xem, để tính `project.addedByMe`; vắng → `false`. */
  get(input: {
    viewer: ViewerId;
    viewerUserId?: number;
    scope: ProjectScope;
    project?: number;
    state?: BacklogState;
    q?: string;
    /** 134: chỉ dòng có Status thuộc tập (rỗng/vắng = không lọc). */
    statuses?: readonly string[];
    /** 134: chỉ dòng chưa assign ai (`isUnassigned`). */
    unassigned?: boolean;
    /** 134: "Việc có thể nhận"; bỏ qua `state`, `statuses`, `unassigned`. */
    view?: BacklogMode;
  }): BacklogView {
    const { tracking, jobs, unitOfWork } = this.deps;
    const claimable = input.view === "claimable";
    const state: BacklogState = claimable ? "open" : (input.state ?? "open");
    const q = input.q?.trim() ? input.q.trim() : null;
    const search = q === null ? null : parseIssueSearch(q);
    return unitOfWork.run((): BacklogView => {
      const active = viewableProjects(tracking.listProjects(), input.scope);
      const projects = active.map((p) => projectInfo(p));
      const selected = input.project === undefined ? resolveViewingProject(tracking.getViewingProject(input.viewer), active) : active.find((p) => p.seq === input.project);
      if (!selected) {
        const filter = { q, statuses: claimable ? [] : [...(input.statuses ?? [])], unassigned: claimable || input.unassigned === true, view: claimable ? ("claimable" as const) : null };
        return { projects, project: null, state, counts: { open: 0, closed: 0 }, total: 0, rows: [], filter, statusOptions: [], claimableStatuses: [] };
      }
      const saved = tracking.getClaimableStatuses(input.viewer, selected.id);
      const statusSet = claimable ? saved : [...(input.statuses ?? [])];
      const unassignedOnly = claimable || input.unassigned === true;
      // "Việc có thể nhận" với tập rỗng không khớp dòng nào; bộ lọc thường với tập rỗng là không lọc Status.
      const matchStatus = (status: string | null): boolean => (claimable || statusSet.length > 0 ? status !== null && statusSet.includes(status) : true);
      const matchAssignee = (r: OnBoardIssue): boolean => !unassignedOnly || isUnassigned(r.assigneeSet, r.issue.assignees);
      const matchState = (closedOnBoard: boolean): boolean => (state === "all" ? true : state === "closed" ? closedOnBoard : !closedOnBoard);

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

      // 134: chip Status đếm sau tìm + chưa assign ai + trạng thái, không tính lọc Status; tên lấy từ mọi dòng trên board + tập đã lưu.
      const optionNames = new Set<string>(saved);
      for (const r of onBoardRows) if (r.status !== null) optionNames.add(r.status);
      const statusOptions = [...optionNames]
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }) || (a < b ? -1 : a > b ? 1 : 0))
        .map((name) => ({ name, count: all.filter((x) => x.r.status === name && matchAssignee(x.r) && matchState(x.r.closedOnBoard)).length }));

      const narrowed = all.filter((x) => matchStatus(x.r.status) && matchAssignee(x.r));
      const counts = { open: narrowed.filter((x) => !x.r.closedOnBoard).length, closed: narrowed.filter((x) => x.r.closedOnBoard).length };
      const filtered = narrowed
        .filter((x) => matchState(x.r.closedOnBoard))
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
          status: r.status,
          assignees: knownAssignees(r.assigneeSet, issue.assignees),
        };
      });
      const addedByMe = input.viewerUserId !== undefined && selected.addedBy?.userId === input.viewerUserId;
      return {
        projects,
        project: { ...projectInfo(selected), lastPolledAt: selected.lastPolledAt, addedByMe },
        state,
        counts,
        total: filtered.length,
        rows,
        filter: { q, statuses: statusSet, unassigned: unassignedOnly, view: claimable ? "claimable" : null },
        statusOptions,
        claimableStatuses: saved,
      };
    });
  }
}
