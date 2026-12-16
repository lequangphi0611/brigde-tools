import { projectInfo, type ProjectInfo } from "./project-info.ts";
import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import { titleContentId, type Content } from "../contexts/tracking/domain/content.ts";
import { matchIssueSearch, parseIssueSearch } from "./issue-search.ts";
import { isUnread, READ_STATE_READ } from "../contexts/tracking/domain/read-state.ts";
import type { TranslationJobRepository } from "../contexts/translation/application/translation-job-repository.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import type { ViewerId } from "../../../shared/viewer.ts";
import type { ProjectScope } from "../../../shared/project-scope.ts";
import { resolveViewingProject, viewableProjects } from "../contexts/tracking/domain/viewing-project.ts";
import { keepRelevant } from "../contexts/tracking/application/relevant-issues.ts";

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
  /** Khớp theo số issue khi tìm dạng "số hoặc chữ" (010 Q-1; các dòng này đứng đầu). Mọi trường hợp khác `false` (108, Nhóm khớp số). */
  readonly matchedByNumber: boolean;
  /** Người xem đang ghim issue này ở Inbox (111). Dòng của `IssueListView.pinned` luôn `true`; dòng ghim khớp tìm nằm trong `issues` với `true`. */
  readonly pinned: boolean;
}

/** Số dòng tối đa của Inbox sau lọc + tìm (010); `total` vẫn là số dòng sau lọc + tìm. */
export const INBOX_LIMIT = 100;

export type InboxState = "open" | "closed" | "all";

/** Tab Inbox (107): `relevant` = Liên quan tới tôi (`keepRelevant`, cùng định nghĩa với chuông, ADR-0050), `all` = Tất cả. */
export type InboxView = "relevant" | "all";

/** DTO `GET /api/issues` (010, Q-5). */
export interface IssueListView {
  /** Danh sách chính: khi không tìm, không gồm dòng đã ghim (111); trần `INBOX_LIMIT`. */
  readonly issues: readonly IssueListRow[];
  /**
   * Khối "Đã ghim" (111 D-3): dòng người xem ghim ∩ project đang xem ∩ tab (Liên quan: liên quan ∪ đã ghim) ∩ lọc trạng thái, mới cập nhật
   * trước, không cắt, ngoài trần và `total`. Luôn `[]` khi đang tìm (dòng ghim khớp tìm nằm trong `issues`).
   */
  readonly pinned: readonly IssueListRow[];
  /** Số dòng của danh sách chính sau lọc + tìm + tab, trước trần (không gồm khối "Đã ghim", 111). */
  readonly total: number;
  /** Sau lọc project, tìm và tab (107), trước lọc trạng thái (đóng hiệu lực `Issue.closed`). */
  readonly counts: { readonly open: number; readonly closed: number };
  readonly projects: readonly ProjectInfo[];
  /** Project đã dùng để lọc (project đang xem hiệu lực, hoặc `seq` được hỏi tường minh); `null`: không có project nào, hoặc `seq` hỏi không thuộc project đang theo dõi. */
  readonly project: ProjectInfo | null;
  /** `view` (107): tab hiệu lực; luôn `"all"` khi người xem chưa khớp GitHub login. */
  readonly filter: { readonly state: InboxState; readonly project: number | null; readonly q: string | null; readonly view: InboxView };
  /** 107: người xem đã khớp GitHub login (`relevantTo !== null`) → web vẽ thanh tab. */
  readonly relevantTab: boolean;
  /** `ghUpdatedAt` của dòng đầu tiên bị cắt bởi `INBOX_LIMIT` (dòng thứ 101 của danh sách chính sau lọc + tìm + sắp); `null` khi `total ≤ INBOX_LIMIT` (108, ghi chú nhóm ngày cuối thiếu). */
  readonly nextOmittedUpdatedAt: string | null;
}

const byId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Read model (ADR-0013, ADR-0024): issue đã tải nội dung của một project (project đang xem hiệu lực của người xem, 048; hoặc `project` tường minh), lọc trạng thái (đóng hiệu lực),
 * tìm theo số / title Nhật / title Việt, tab Liên quan tới tôi (107: `keepRelevant` sau tìm, trước `counts` và trần; 111: gồm cả dòng đã ghim),
 * mới cập nhật trước, khối "Đã ghim" tách khỏi danh sách chính khi không tìm (111), trần `INBOX_LIMIT` (chỉ danh sách chính). Chỉ đọc, trong
 * một `UnitOfWork`.
 */
export class IssueListQuery {
  constructor(
    private readonly deps: { tracking: TrackingRepository; jobs: TranslationJobRepository; unitOfWork: UnitOfWork },
  ) {}

  /**
   * `relevantTo` (107, như `UnreadQuery`): login GitHub đã khớp của người xem; `null`/vắng (chưa khớp) → tab hiệu lực luôn `all`, `view` bị
   * bỏ qua. Đã khớp: tab hiệu lực = `view ?? "relevant"`. Tab `all` không đọc gì thêm (không tập assignee, bản ghi tay, content).
   */
  list(input: {
    viewer: ViewerId;
    scope: ProjectScope;
    state?: InboxState;
    project?: number;
    q?: string;
    view?: InboxView;
    relevantTo?: string | null;
  }): IssueListView {
    const { tracking, jobs, unitOfWork } = this.deps;
    const state = input.state ?? "open";
    const relevantTo = input.relevantTo ?? null;
    const view: InboxView = relevantTo === null ? "all" : (input.view ?? "relevant");
    const relevantTab = relevantTo !== null;
    const q = input.q?.trim() ? input.q.trim() : null;
    const search = q === null ? null : parseIssueSearch(q);
    return unitOfWork.run((): IssueListView => {
      const active = viewableProjects(tracking.listProjects(), input.scope);
      const projects = active.map((p) => projectInfo(p));
      const selected =
        input.project === undefined
          ? (resolveViewingProject(tracking.getViewingProject(input.viewer), active) ?? undefined)
          : active.find((p) => p.seq === input.project);
      const filter = { state, project: input.project ?? selected?.seq ?? null, q, view };
      if (!selected) return { issues: [], pinned: [], total: 0, counts: { open: 0, closed: 0 }, projects, project: null, filter, relevantTab, nextOmittedUpdatedAt: null };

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
      // 111: ghim của người xem, đọc một lần trên tập sau tìm (mọi tab, mọi người xem).
      const pins = tracking.getInboxPins(input.viewer, candidates.map((c) => c.issue.id));
      // 107: tab Liên quan lọc sau tìm, trước counts / lọc trạng thái / trần (cùng snapshot với chuông).
      // 111: tab Liên quan ở Inbox = liên quan ∪ đã ghim (dòng ghim không qua keepRelevant), giữ thứ tự gốc. Chuông không đổi.
      if (view === "relevant") {
        const relevant = new Set(
          keepRelevant(tracking, input.viewer, candidates.filter((c) => !pins.has(c.issue.id)), relevantTo).map((c) => c.issue.id),
        );
        candidates = candidates.filter((c) => pins.has(c.issue.id) || relevant.has(c.issue.id));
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
      // 111: khi không tìm, dòng ghim tách thành khối riêng (không cắt, không lặp ở danh sách chính); đang tìm thì khối rỗng.
      const pinnedCandidates = search ? [] : filtered.filter((c) => pins.has(c.issue.id));
      const main = search ? filtered : filtered.filter((c) => !pins.has(c.issue.id));
      const shownCandidates = main.slice(0, INBOX_LIMIT);
      const shown = [...pinnedCandidates, ...shownCandidates].map((c) => c.issue);
      const nextOmittedUpdatedAt = main[INBOX_LIMIT]?.issue.ghUpdatedAt ?? null;

      if (!search) {
        titles = titleOf(shown.map((i) => i.id));
        translations = translationsOf(titles);
      }
      const readStates = tracking.listReadStates(input.viewer, shown.map((i) => i.id));
      const rowOf = ({ issue: i, byNumber }: { issue: (typeof scoped)[number]; byNumber: boolean }): IssueListRow => {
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
          matchedByNumber: byNumber,
          pinned: pins.has(i.id),
        };
      };
      const issues = shownCandidates.map(rowOf);
      const pinned = pinnedCandidates.map(rowOf);
      return { issues, pinned, total: main.length, counts, projects, project: projectInfo(selected), filter, relevantTab, nextOmittedUpdatedAt };
    });
  }
}
