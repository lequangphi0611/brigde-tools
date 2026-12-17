import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import { titleContentId, type Content } from "../contexts/tracking/domain/content.ts";
import type { IssueBoard } from "../contexts/tracking/domain/issue.ts";
import type { RelatedIssueRef } from "../contexts/tracking/domain/issue-relations.ts";
import { isIssueInScope, scopedBoardOf } from "../contexts/tracking/domain/issue-scope.ts";
import { relatedIssueVisibility } from "../contexts/tracking/domain/related-issue-visibility.ts";
import type { TranslationJobRepository } from "../contexts/translation/application/translation-job-repository.port.ts";
import type { ProjectScope } from "../../../shared/project-scope.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";

/**
 * Một issue liên quan (cha hoặc con) trong JSON của `GET /api/issues/:id/sub-issues` (054a D-6, hợp đồng cho 054b).
 * `in_app`: issue của app trong phạm vi người xem; `off_board`: thẻ ngoài board (title + link từ quan hệ đã lưu, không Status/assignee).
 */
export type RelatedIssueView =
  | {
      readonly kind: "in_app";
      readonly id: string;
      readonly repo: string;
      readonly number: number;
      readonly url: string;
      readonly titleSource: string;
      readonly titleTranslation: { readonly text: string; readonly stale: boolean } | null;
      readonly closed: boolean;
      readonly status: string | null;
      readonly assignees: readonly string[];
      readonly contentsLoaded: boolean;
      readonly subIssueCount: number | null;
    }
  | { readonly kind: "off_board"; readonly repo: string; readonly number: number; readonly url: string; readonly title: string; readonly closed: boolean };

/** DTO của `GET /api/issues/:id/sub-issues` (054a). */
export interface IssueSubIssuesView {
  readonly issueId: string;
  /** `null`: không có cha (hoặc chưa quan sát); `{ kind: "hidden" }`: cha ngoài phạm vi người xem (không lộ gì). */
  readonly parent: RelatedIssueView | { readonly kind: "hidden" } | null;
  /** `null`: chưa quan sát quan hệ. `hidden`, `inaccessible` chỉ là số (không vị trí, không id). */
  readonly subIssues: {
    readonly total: number;
    readonly items: readonly RelatedIssueView[];
    readonly hidden: number;
    readonly inaccessible: number;
  } | null;
}

/**
 * Read model quan hệ cha/con (054a, ADR-0013, ADR-0058 QĐ 7): quan hệ đã lưu (Tracking) + thẻ, Status trên board, tập assignee,
 * title (Tracking) + bản dịch title (Translation). Một `UnitOfWork.run`, không gọi `gh`, không ghi. Phân loại theo phạm vi người xem
 * bằng `relatedIssueVisibility` (Tracking domain); không có quy tắc nghiệp vụ ở đây.
 */
export class IssueSubIssuesQuery {
  constructor(private readonly deps: { tracking: TrackingRepository; jobs: TranslationJobRepository; unitOfWork: UnitOfWork }) {}

  /** `undefined` khi issue không có hoặc ngoài phạm vi (như trang issue). */
  get(issueId: string, scope: ProjectScope): IssueSubIssuesView | undefined {
    const { tracking, jobs, unitOfWork } = this.deps;
    return unitOfWork.run(() => {
      const issue = tracking.getIssue(issueId);
      if (!issue || !isIssueInScope(tracking.listBoardsOf([issueId]), scope)) return undefined;
      const relations = tracking.getRelations([issueId]).get(issueId);
      if (!relations) return { issueId, parent: null, subIssues: null };

      const refs = [relations.parent, ...relations.subIssues.nodes].filter((r): r is RelatedIssueRef => r !== null);
      const ids = [...new Set(refs.map((r) => r.nodeId))];
      const stored = tracking.getIssues(ids);
      const boardsOf = groupBoards(tracking.listBoardsOf(ids));
      const viewedRepo = issue.repo ?? tracking.listIssueCards([issueId]).get(issueId)?.repo ?? null;
      const visibility = new Map(
        ids.map((id) => {
          const ref = refs.find((r) => r.nodeId === id)!;
          return [id, relatedIssueVisibility({ stored: stored.has(id), boards: boardsOf.get(id) ?? [], scope, repo: ref.repo, viewedRepo })] as const;
        }),
      );

      const inApp = ids.filter((id) => visibility.get(id) === "in_app");
      const cards = tracking.listIssueCards(inApp);
      const titles = new Map<string, Content>(
        tracking
          .listTitles(inApp)
          .filter((c) => c.id === titleContentId(c.issueId))
          .map((c) => [c.issueId, c] as const),
      );
      const translations = new Map(jobs.listTranslations([...titles.values()].map((t) => t.id)).map((t) => [t.contentId, t]));
      const assigneeSets = tracking.getAssigneeSets(inApp);
      const childRelations = tracking.getRelations(inApp);

      const viewOf = (ref: RelatedIssueRef): RelatedIssueView | { readonly kind: "hidden" } => {
        const kind = visibility.get(ref.nodeId)!;
        if (kind === "hidden") return { kind };
        if (kind === "off_board") return { kind, repo: ref.repo, number: ref.number, url: ref.url, title: ref.title, closed: ref.state === "CLOSED" };
        const row = stored.get(ref.nodeId)!;
        const title = titles.get(ref.nodeId);
        const translation = title ? translations.get(title.id) : undefined;
        return {
          kind,
          id: ref.nodeId,
          repo: ref.repo,
          number: ref.number,
          url: ref.url,
          titleSource: title?.text ?? cards.get(ref.nodeId)?.title ?? ref.title,
          titleTranslation: translation && title ? { text: translation.text, stale: translation.sourceHash !== title.hash } : null,
          closed: row.closed,
          status: scopedBoardOf(boardsOf.get(ref.nodeId) ?? [], scope)?.status ?? null,
          assignees: [...(assigneeSets.get(ref.nodeId)?.logins ?? row.assignees ?? [])],
          contentsLoaded: row.contentsLoaded,
          subIssueCount: childRelations.get(ref.nodeId)?.subIssues.total ?? null,
        };
      };

      const items: RelatedIssueView[] = [];
      let hidden = 0;
      let inaccessible = 0;
      for (const node of relations.subIssues.nodes) {
        if (node === null) inaccessible++;
        else {
          const view = viewOf(node);
          if (view.kind === "hidden") hidden++;
          else items.push(view);
        }
      }
      return {
        issueId,
        parent: relations.parent === null ? null : viewOf(relations.parent),
        subIssues: { total: relations.subIssues.total, items, hidden, inaccessible },
      };
    });
  }
}

function groupBoards(boards: readonly IssueBoard[]): Map<string, IssueBoard[]> {
  const out = new Map<string, IssueBoard[]>();
  for (const b of boards) {
    const list = out.get(b.issueId);
    if (list) list.push(b);
    else out.set(b.issueId, [b]);
  }
  return out;
}
