import { createHash } from "node:crypto";
import type { ViewerId } from "../../../../../shared/viewer.ts";
import { assigneeKeyOf } from "../domain/assignee-change.ts";
import { CLEANUP_HOLDS, cleanupCutoff, cleanupHold, isCleanupDue, isFreshScan, type CleanupHold } from "../domain/content-cleanup.ts";
import type { StoredIssue } from "../domain/issue.ts";
import { interestOn, relevanceFor, type ManualInterest, type RelevanceContent } from "../domain/relevance.ts";
import { isAfter } from "../domain/timestamps.ts";
import type { CachedTranslationsSize } from "./cached-translations.port.ts";
import type { GitHubLoginOwners } from "./github-login-owners.port.ts";
import type { IssueTranslations } from "./issue-translations.port.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export interface CleanableIssue {
  readonly issue: StoredIssue;
  /** App không còn quét issue này (rời board, board tạm dừng hay quét không được): phải hỏi GitHub là còn đóng rồi mới dọn. */
  readonly askGitHub: boolean;
}

export interface CleanableIssues {
  /** Đóng lâu nhất trước. */
  readonly issues: readonly CleanableIssue[];
  /** Issue đóng đủ lâu mà vẫn giữ, đếm theo lý do đầu tiên. */
  readonly kept: Readonly<Record<CleanupHold, number>>;
}

/**
 * Nơi duy nhất quyết định issue nào dọn được nội dung (230): xem trước, bật luật và lượt dọn cùng hỏi ở đây nên không lệch nhau. Chỉ đọc; gọi trong
 * `UnitOfWork.run` của bên gọi.
 */
export class FindCleanableIssues {
  constructor(private readonly deps: { readonly repository: TrackingRepository; readonly translations: IssueTranslations; readonly owners: Pick<GitHubLoginOwners, "possibleViewersOf"> }) {}

  /** `among`: chỉ xét lại các issue này. */
  find(afterDays: number, now: Date, among?: readonly string[]): CleanableIssues {
    const { repository, translations } = this.deps;
    const cutoff = cleanupCutoff(afterDays, now);
    const candidates = among === undefined ? repository.listClosedWithContents() : [...repository.getIssues(among).values()];
    const due = candidates.filter((i) => isCleanupDue(i, cutoff));
    const ids = due.map((i) => i.id);
    const cards = repository.listIssueCards(ids);
    const pinned = repository.pinnedIssues(ids);
    const interests = repository.listManualInterests(ids);
    const markedUnread = repository.markedUnreadIssues(ids);
    const translatedAt = repository.listLastTranslatedAt(ids);
    const busy = translations.busyIssues(ids, new Date(cutoff).toISOString());
    const kept = Object.fromEntries(CLEANUP_HOLDS.map((h) => [h, 0])) as Record<CleanupHold, number>;
    const free = due.filter((issue) => {
      const seenAt = cards.get(issue.id)?.ghUpdatedAt ?? issue.ghUpdatedAt;
      const hold = cleanupHold(
        {
          pinned: pinned.has(issue.id),
          interested: [...(interests.get(issue.id)?.values() ?? [])].some((m) => m.state === "on"),
          markedUnread: markedUnread.has(issue.id),
          ghUpdatedAt: isAfter(issue.ghUpdatedAt, seenAt) ? issue.ghUpdatedAt : seenAt,
          usedAt: [issue.contentsFetchedAt, translatedAt.get(issue.id)],
          translating: busy.has(issue.id),
        },
        cutoff,
      );
      if (hold !== null) kept[hold]++;
      return hold === null;
    });
    const involved = this.involved(free.map((i) => i.id), interests);
    kept.involved = involved.size;
    const scanned = this.scannedNow(free.map((i) => i.id), now);
    const issues = free
      .filter((i) => !involved.has(i.id))
      .map((issue) => ({ issue, askGitHub: !scanned.has(issue.id) || !cards.has(issue.id) }))
      .sort((a, b) => Date.parse(a.issue.closedSince!) - Date.parse(b.issue.closedSince!) || (a.issue.id < b.issue.id ? -1 : 1));
    return { issues, kept };
  }

  /** Issue đang nằm trên một board mà app vừa quét được: trạng thái đóng app đang giữ là thật. */
  private scannedNow(issueIds: readonly string[], now: Date): Set<string> {
    const { repository } = this.deps;
    const fresh = new Set(repository.listProjects().filter((p) => isFreshScan(p.lastPolledAt, now)).map((p) => p.id));
    return new Set(repository.listBoardsOf(issueIds).filter((b) => b.projectScanned && b.projectBaselined && b.onBoard && fresh.has(b.projectId)).map((b) => b.issueId));
  }

  /**
   * Issue mà nút Quan tâm đang bật với ai đó vì họ được nhắc tên hay đã comment (cùng luật `relevanceFor` với trang issue, kể cả lần Bỏ quan tâm). Login
   * chưa tra được trên GitHub cũng tính: một lần GitHub lỗi không được làm mất lý do giữ.
   */
  private involved(issueIds: readonly string[], interests: ReadonlyMap<string, ReadonlyMap<ViewerId, ManualInterest>>): Set<string> {
    const { repository, owners } = this.deps;
    const contents = repository.listRelevanceContents(issueIds);
    const viewersOf = new Map<string, readonly ViewerId[]>();
    const loginsIn = (list: readonly RelevanceContent[]): Set<string> => new Set(list.flatMap((c) => [...c.mentions, ...(c.kind === "comment" && c.author !== null ? [assigneeKeyOf(c.author)] : [])]));
    const isInvolved = (issueId: string): boolean => {
      const list = contents.get(issueId) ?? [];
      return [...loginsIn(list)].some((login) => {
        if (!viewersOf.has(login)) viewersOf.set(login, owners.possibleViewersOf([login]));
        return viewersOf.get(login)!.some((viewer) => interestOn(relevanceFor({ assignees: [], contents: list, manualInterest: interests.get(issueId)?.get(viewer) ?? null }, login).reasons));
      });
    };
    return new Set(issueIds.filter(isInvolved));
  }
}

/** Dấu của đúng những gì admin vừa xem: số ngày, danh sách issue, hay hai con số của bộ đệm (231) khác đi thì dấu khác. */
export function cleanupPreviewId(afterDays: number, issues: readonly CleanableIssue[], cache: CachedTranslationsSize): string {
  const ids = issues.map((i) => i.issue.id).sort();
  return createHash("sha256").update(JSON.stringify([afterDays, ids, cache.entries, cache.bytes])).digest("hex").slice(0, 32);
}
