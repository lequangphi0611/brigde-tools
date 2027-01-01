import type { DomainEvent } from "../../../../../shared/events/domain-event.ts";
import type { GitHubIssueSnapshot } from "../../../shared/ports/github-gateway.port.ts";
import { contentsOf, diffContents } from "../domain/diff-contents.ts";
import type { StoredIssue } from "../domain/issue.ts";
import { FRESH_SCAN_MS } from "../domain/content-cleanup.ts";
import { laterTimestamp } from "../domain/timestamps.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

/** Issue đã tải nội dung từ một snapshot. Mốc là giá trị đã tính sẵn (không bao giờ lùi). */
export function detailedIssue(projectId: string, s: GitHubIssueSnapshot, ghUpdatedAt: string, closed = false): StoredIssue {
  return { id: s.nodeId, projectId, ghUpdatedAt, closed, contentsLoaded: true, repo: s.repo, number: s.number, url: s.url, assignees: [...s.assignees] };
}

export interface RefreshedIssue {
  /** `ContentChanged` cần phát nếu bên gọi muốn báo (comment mới, nội dung đã biết bị sửa; 230: nội dung cũ vừa lấy lại, `catch_up`); rỗng nếu không có gì. */
  readonly events: DomainEvent[];
  readonly newComments: number;
  readonly edited: number;
}

/**
 * Một lần `refresh` của một issue đã biết (005b, ADR-0018): ghi issue với `contentsLoaded = true`, mốc
 * `max(previous, observed, snapshot)`, ghi nội dung đổi, phân loại theo mốc `M = previous.ghUpdatedAt` trước khi ghi.
 * (230) Issue từng bị dọn mà nay mở: nội dung cũ được lưu lại và dịch bù, kể cả khi đã có người tải lại lúc còn đóng (bản dịch cũ đã mất), và cả title (việc dịch title bị lỗi trước khi dọn cũng đã bị bỏ),
 * không tính là mới; comment tới sau khi dọn vẫn là mới. Đang đóng thì chỉ lưu, dấu dọn còn nguyên.
 * `silent` (006b): như trên nhưng không phát event. Dùng chung cho `PollCycle` (`refresh`, `refresh_silent`) và `LoadIssueOnDemand`. Chạy trong transaction của bên gọi; không phát event.
 */
export function refreshIssue(input: {
  repository: TrackingRepository;
  previous: StoredIssue;
  snapshot: GitHubIssueSnapshot;
  /** Mốc GitHub đã thấy ngoài snapshot (poll: `stamp.updatedAt`). */
  observedUpdatedAt: string;
  closed: boolean;
  occurredAt: string;
  /** 006b: issue không theo dõi → vẫn ghi issue + nội dung, mốc tiến, nhưng không trả event nào. */
  silent?: boolean;
}): RefreshedIssue {
  const { repository, previous, snapshot, observedUpdatedAt, closed, occurredAt, silent = false } = input;
  const storedHashes = new Map(repository.listContents(snapshot.nodeId).map((c) => [c.id, c.hash]));
  const cleanedAt = previous.contentsCleanedAt;
  // Lúc dọn app đã biết GitHub yên lặng nhiều ngày, tính tới lần quét gần nhất (không quá 24 giờ trước đó): comment cũ hơn vậy không thể là mới, dù mốc đứng yên vì issue ở nhiều board.
  const mark = cleanedAt === undefined ? previous.ghUpdatedAt : laterTimestamp(previous.ghUpdatedAt, new Date(Date.parse(cleanedAt) - FRESH_SCAN_MS).toISOString());
  const diff = diffContents({ snapshot, storedHashes, contentsLoaded: previous.contentsLoaded, previousUpdatedAt: mark });
  repository.saveIssue(detailedIssue(previous.projectId, snapshot, laterTimestamp(previous.ghUpdatedAt, laterTimestamp(observedUpdatedAt, snapshot.updatedAt)), closed));
  repository.upsertContents(snapshot.nodeId, diff.upserts);
  const reopened = cleanedAt !== undefined && !closed;
  if (reopened) repository.restoreContents(snapshot.nodeId);
  const events: DomainEvent[] = [];
  if (silent) return { events, newComments: diff.newComments.length, edited: diff.edited.length };
  if (diff.newComments.length > 0) {
    events.push({ type: "ContentChanged", projectId: previous.projectId, issueId: snapshot.nodeId, contentIds: diff.newComments, reason: "new_comment", occurredAt });
  }
  if (diff.edited.length > 0) {
    events.push({ type: "ContentChanged", projectId: previous.projectId, issueId: snapshot.nodeId, contentIds: diff.edited, reason: "edited", occurredAt });
  }
  if (reopened) {
    const changed = new Set([...diff.newComments, ...diff.edited]);
    const restored = contentsOf(snapshot).map((c) => c.id).filter((id) => !changed.has(id));
    if (restored.length > 0) events.push({ type: "ContentChanged", projectId: previous.projectId, issueId: snapshot.nodeId, contentIds: restored, reason: "catch_up", occurredAt });
  }
  return { events, newComments: diff.newComments.length, edited: diff.edited.length };
}

