import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import { titleContentId, type Content } from "../contexts/tracking/domain/content.ts";
import { matchIssueSearch, parseIssueSearch } from "./issue-search.ts";
import { isUnread, READ_STATE_READ } from "../contexts/tracking/domain/read-state.ts";
import type { TranslationJobRepository } from "../contexts/translation/application/translation-job-repository.port.ts";
import type { TrackedProject } from "../contexts/tracking/domain/issue.ts";
import type { UnitOfWork } from "../shared/ports/unit-of-work.port.ts";
import type { ViewerId } from "../shared/viewer.ts";
import { resolveViewingProject } from "../contexts/tracking/domain/viewing-project.ts";

/** Một dòng của danh sách tối thiểu ở `/` (008). `GET /api/issues` trả `IssueListView`. */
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

/** Số dòng tối đa của Inbox sau lọc + tìm (010); `total` vẫn là số dòng sau lọc + tìm. */
export const INBOX_LIMIT = 100;

export type InboxState = "open" | "closed" | "all";

export interface InboxProjectInfo {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
  /** Số issue chưa đọc (định nghĩa như chuông, 006b) đang nằm trên board của project này (048). */
  readonly unreadCount: number;
}

/** DTO `GET /api/issues` (010, Q-5). */
export interface IssueListView {
  readonly issues: readonly IssueListRow[];
  readonly total: number;
  /** Sau lọc project và tìm, trước lọc trạng thái (đóng hiệu lực `Issue.closed`). */
  readonly counts: { readonly open: number; readonly closed: number };
  readonly projects: readonly InboxProjectInfo[];
  /** Project đã dùng để lọc (project đang xem hiệu lực, hoặc `seq` được hỏi tường minh); `null`: không có project nào, hoặc `seq` hỏi không thuộc project đang theo dõi. */
  readonly project: InboxProjectInfo | null;
  readonly filter: { readonly state: InboxState; readonly project: number | null; readonly q: string | null };
}

export const info = (p: TrackedProject, unread: ReadonlyMap<string, number> = new Map()): InboxProjectInfo => ({
  seq: p.seq, title: p.title, owner: p.owner, ownerType: p.ownerType, number: p.number, unreadCount: unread.get(p.id) ?? 0,
});

const byId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Read model (ADR-0013, ADR-0024): issue đã tải nội dung của một project (project đang xem hiệu lực của người xem, 048; hoặc `project` tường minh), lọc trạng thái (đóng hiệu lực),
 * tìm theo số / title Nhật / title Việt, mới cập nhật trước, trần `INBOX_LIMIT`. Chỉ đọc, trong một `UnitOfWork`.
 */
export class IssueListQuery {
  constructor(
    private readonly deps: { tracking: TrackingRepository; jobs: TranslationJobRepository; unitOfWork: UnitOfWork },
  ) {}

  list(input: { viewer: ViewerId; state?: InboxState; project?: number; q?: string }): IssueListView {
    const { tracking, jobs, unitOfWork } = this.deps;
    const state = input.state ?? "open";
    const q = input.q?.trim() ? input.q.trim() : null;
    const search = q === null ? null : parseIssueSearch(q);
    return unitOfWork.run((): IssueListView => {
      const active = tracking.listProjects();
      const unreadByProject = tracking.countUnreadByProject();
      const projects = active.map((p) => info(p, unreadByProject));
      const selected =
        input.project === undefined
          ? (resolveViewingProject(tracking.getViewingProject(input.viewer), active) ?? undefined)
          : active.find((p) => p.seq === input.project);
      const filter = { state, project: input.project ?? selected?.seq ?? null, q };
      if (!selected) return { issues: [], total: 0, counts: { open: 0, closed: 0 }, projects, project: null, filter };

      const scoped = tracking.listLoadedIssues({ onBoardOfProject: selected.id });
      const titleOf = (ids: readonly string[]): Map<string, Content> =>
        new Map(
          tracking
            .listTitles(ids)
            .filter((c) => c.id === titleContentId(c.issueId))
            .map((c) => [c.issueId, c] as const),
        );
      const translationsOf = (titles: Map<string, Content>) =>
        new Map(jobs.listTranslations([...titles.values()].map((t) => t.id)).map((t) => [t.contentId, t]));

      let titles = new Map<string, Content>();
      let translations = translationsOf(titles);
      let candidates = scoped.map((issue) => ({ issue, byNumber: false }));
      if (search) {
        titles = titleOf(scoped.map((i) => i.id));
        translations = translationsOf(titles);
        candidates = [];
        for (const issue of scoped) {
          const title = titles.get(issue.id);
          const translation = title ? translations.get(title.id) : undefined;
          const found = matchIssueSearch(search, {
            repo: issue.repo,
            number: issue.number,
            titles: [title?.text, translation?.text].filter((t): t is string => t !== undefined),
          });
          if (found.matched) candidates.push({ issue, byNumber: found.byNumber });
        }
      }

      const counts = { open: candidates.filter((c) => !c.issue.closed).length, closed: candidates.filter((c) => c.issue.closed).length };
      const filtered = candidates
        .filter((c) => (state === "all" ? true : state === "closed" ? c.issue.closed : !c.issue.closed))
        .sort(
          (a, b) =>
            Number(b.byNumber) - Number(a.byNumber) ||
            Date.parse(b.issue.ghUpdatedAt) - Date.parse(a.issue.ghUpdatedAt) ||
            byId(a.issue.id, b.issue.id),
        );
      const shown = filtered.slice(0, INBOX_LIMIT).map((c) => c.issue);

      if (!search) {
        titles = titleOf(shown.map((i) => i.id));
        translations = translationsOf(titles);
      }
      const readStates = tracking.listReadStates(shown.map((i) => i.id));
      const issues = shown.map((i): IssueListRow => {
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
      return { issues, total: filtered.length, counts, projects, project: info(selected, unreadByProject), filter };
    });
  }
}
