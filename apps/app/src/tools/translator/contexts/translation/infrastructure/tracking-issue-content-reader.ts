import { inScope, type ProjectScope } from "../../../../../shared/project-scope.ts";
import type { TrackingRepository } from "../../tracking/application/tracking-repository.port.ts";
import type { IssueContentReader, IssueContentSnapshot, IssueContentView, ReadContent } from "../application/issue-content-reader.port.ts";

const KIND_ORDER = { title: 0, body: 1, comment: 2 } as const;

/**
 * Adapter `IssueContentReader` bọc `TrackingRepository` (ACL, ADR-0012): chỗ duy nhất Translation chạm vào Tracking.
 * Ánh xạ `Content` của Tracking sang `ReadContent` của Translation.
 */
export class TrackingIssueContentReader implements IssueContentReader {
  constructor(private readonly tracking: TrackingRepository) {}

  read(issueId: string, contentIds: readonly string[]): IssueContentView | undefined {
    const wanted = new Set(contentIds);
    return this.view(issueId, (id) => wanted.has(id));
  }

  readAll(issueId: string): IssueContentSnapshot | undefined {
    const view = this.view(issueId, () => true);
    const issue = this.tracking.getIssue(issueId);
    return view && issue && { ...view, projectId: issue.projectId };
  }

  /**
   * Cùng luật với `isIssueInScope` của Tracking (031, D-1), viết lại trên port đọc vì context này chỉ được chạm
   * `tracking/application/*.port.ts` (L9): `all` luôn đúng; `only` cần một board đang chứa issue, của project đang theo dõi, trong phạm vi.
   */
  isInScope(issueId: string, scope: ProjectScope): boolean {
    if (!this.tracking.getIssue(issueId)) return false;
    if (scope.kind === "all") return true;
    return this.tracking.listBoardsOf([issueId]).some((b) => b.onBoard && b.projectActive && inScope(scope, b.projectId));
  }

  private view(issueId: string, include: (contentId: string) => boolean): IssueContentView | undefined {
    const issue = this.tracking.getIssue(issueId);
    if (!issue) return undefined;
    const all = this.tracking.listContents(issueId);
    const contents: ReadContent[] = all
      .filter((c) => include(c.id))
      .map((c) => ({ contentId: c.id, kind: c.kind, text: c.text, hash: c.hash, createdAt: c.ghCreatedAt }))
      .sort(
        (a, b) =>
          KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
          Date.parse(a.createdAt ?? "") - Date.parse(b.createdAt ?? "") ||
          a.contentId.localeCompare(b.contentId),
      );
    return { closed: issue.closed, listening: issue.listening !== false, title: all.find((c) => c.kind === "title")?.text ?? null, contents };
  }
}
