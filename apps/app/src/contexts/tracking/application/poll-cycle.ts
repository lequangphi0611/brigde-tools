import type { DomainEvent } from "../../../shared/events/domain-event.ts";
import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { DomainEventPublisher } from "../../../shared/ports/domain-event-publisher.port.ts";
import {
  GitHubFailure,
  type GitHubGateway,
  type GitHubIssueSnapshot,
  type ProjectRef,
  type ProjectScan,
} from "../../../shared/ports/github-gateway.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { scanStatusField, type CloseRule } from "../domain/close-rule.ts";
import { contentsOf } from "../domain/diff-contents.ts";
import { baselineWrite } from "../domain/baseline-write.ts";
import { effectiveClosed } from "../domain/effective-closed.ts";
import { trackedProjectId, type IssueBoard, type StoredIssue } from "../domain/issue.ts";
import { isAfter, laterTimestamp } from "../domain/timestamps.ts";
import { needsDetails, trackingDecision, type TrackingDecision } from "../domain/tracking-decision.ts";
import type { PollFailureCause, PollReport, PollStats, PollWarning } from "./poll-report.ts";
import { detailedIssue, refreshIssue } from "./refresh-issue.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

/** Cấu hình một project (tham số thuần; 005c đọc từ config.json). */
export interface PollProjectConfig extends ProjectRef, CloseRule {}

export interface PollCycleDeps {
  readonly github: GitHubGateway;
  readonly repository: TrackingRepository;
  readonly unitOfWork: UnitOfWork;
  readonly publisher: DomainEventPublisher;
  readonly clock: Clock;
  readonly project: PollProjectConfig;
  /** Phân loại lỗi lưu trữ (lắp ở composition root): `undefined` = không phải lỗi lưu trữ. */
  readonly classifyStorageError: (e: unknown) => { sqliteCode?: number } | undefined;
  /** Đồng hồ đo thời gian chạy (ms); mặc định `performance.now`. */
  readonly elapsedClock?: () => number;
}

/** Một chu kỳ poll của một project (ADR-0010, ADR-0011). Mọi `await` xong trước khi mở transaction đầu tiên. */
export class PollCycle {
  private inFlight: Promise<PollReport> | null = null;

  constructor(private readonly deps: PollCycleDeps) {}

  /** Gọi khi một chu kỳ đang chạy thì nhận lại kết quả của chu kỳ đó (không chạy chồng). */
  run(): Promise<PollReport> {
    if (this.inFlight) return this.inFlight;
    const running = this.runOnce().finally(() => {
      this.inFlight = null;
    });
    this.inFlight = running;
    return running;
  }

  private async runOnce(): Promise<PollReport> {
    const timer = this.deps.elapsedClock ?? (() => performance.now());
    const started = timer();
    const ms = () => Math.round(timer() - started);
    try {
      return await this.runCycle(ms);
    } catch (e) {
      return { status: "FAIL", cause: this.failureCause(e), ms: ms() };
    }
  }

  private failureCause(e: unknown): PollFailureCause {
    if (e instanceof GitHubFailure) return { type: "github", reason: e.reason };
    const storage = this.deps.classifyStorageError(e);
    if (storage) return { type: "storage", ...(storage.sqliteCode !== undefined ? { sqliteCode: storage.sqliteCode } : {}) };
    return { type: "internal" };
  }

  private async runCycle(ms: () => number): Promise<PollReport> {
    const { github, repository, unitOfWork, publisher, clock, project } = this.deps;
    const projectId = trackedProjectId(project);
    const existing = repository.getProject(projectId);
    const baselined = existing?.baselinedAt != null;

    // Pha bất đồng bộ (không ghi gì): quét rồi lấy chi tiết.
    const scan = await github.scanProject(project, { statusField: scanStatusField(project) });
    const scanIds = scan.issues.map((s) => s.nodeId);
    // 013a: stored và board khác đọc theo lô, trên toàn app (issue có thể do project khác lưu).
    const stored = repository.getIssues(scanIds);
    const others = otherBoardsByIssue(repository.listBoardsOf(scanIds), projectId);
    const planned = scan.issues
      .map((stamp) => ({
        stamp,
        decision: trackingDecision({ stamp, stored: stored.get(stamp.nodeId), closeRule: project, baselined, otherBoards: countedBoards(others.get(stamp.nodeId)) }),
      }))
      .sort((a, b) => Date.parse(a.stamp.updatedAt) - Date.parse(b.stamp.updatedAt) || a.stamp.nodeId.localeCompare(b.stamp.nodeId));
    const ids = planned.filter((p) => needsDetails(p.decision.kind)).map((p) => p.stamp.nodeId);
    const details = ids.length > 0 ? await github.fetchIssueDetails(ids) : { issues: [], missing: [] };
    const snapshots = new Map(details.issues.map((s) => [s.nodeId, s]));

    const counts = { newIssues: 0, newComments: 0, edited: 0, closedChanged: 0, failed: 0, missing: 0 };
    const baseStats = {
      issues: scan.issues.length,
      closed: planned.filter((p) => p.decision.closedHere).length,
      skipped: scan.skipped,
      pages: scan.pages,
      details: ids.length,
    };
    const warn = warning(scan, project);
    const now = () => clock.now().toISOString();

    // Pha ghi (đồng bộ).
    const ensured = repository.ensureProject({ id: projectId, owner: project.owner, ownerType: project.ownerType, number: project.number });
    if (scan.title !== null && scan.title !== ensured.title) repository.setProjectTitle(projectId, scan.title);
    if (!baselined) {
      unitOfWork.run(() => {
        // Đọc lại trong transaction: project khác có thể vừa ghi issue (013a Q-5).
        const current = repository.getIssues(scanIds);
        const boards = otherBoardsByIssue(repository.listBoardsOf(scanIds), projectId);
        for (const { stamp, decision } of planned) {
          const id = stamp.nodeId;
          const row = current.get(id);
          const mine = boards.get(id);
          const write = baselineWrite(row, (mine ?? []).some((b) => b.projectActive && b.onBoard && b.projectBaselined));
          const closed = effectiveClosed(decision.closedHere, countedBoards(mine));
          if (write === "insert_mark") repository.saveIssue(markOnly(projectId, id, stamp.updatedAt, closed));
          else if (write === "advance_mark" && row) repository.saveIssue({ ...row, ghUpdatedAt: laterTimestamp(row.ghUpdatedAt, stamp.updatedAt), closed });
          else repository.setIssueClosed(id, closed);
          repository.saveProjectIssue({ projectId, issueId: id, closed: decision.closedHere, onBoard: true });
        }
        repository.setOnBoard(projectId, scanIds);
        repository.markBaselined(projectId, now());
      });
      repository.markPolled(projectId, now());
      return { status: "BASELINE", stats: { ...baseStats, ...counts }, ...(warn ? { warn } : {}), ms: ms() };
    }

    for (const { stamp, decision } of planned) {
      const snapshot = snapshots.get(stamp.nodeId);
      if (needsDetails(decision.kind) && !snapshot) {
        counts.missing++;
        continue;
      }
      try {
        const result = unitOfWork.run(() => {
          // Đọc lại trong transaction: nếu chu kỳ khác đã xử lý issue này thì bỏ qua (không phát event trùng, ADR-0011).
          const current = repository.getIssue(stamp.nodeId);
          const mine = otherBoardsByIssue(repository.listBoardsOf([stamp.nodeId]), projectId).get(stamp.nodeId);
          const again = trackingDecision({ stamp, stored: current, closeRule: project, baselined: true, otherBoards: countedBoards(mine) });
          if (again.kind !== decision.kind) return { newIssues: 0, newComments: 0, edited: 0, closedChanged: 0 };
          const events: DomainEvent[] = [];
          const delta = { newIssues: 0, newComments: 0, edited: 0, closedChanged: 0 };
          apply({ repository, decision: again, projectId, stamp, previous: current, snapshot, events, delta, occurredAt: now() });
          // 013a: ghi hàng project_issue và đóng hiệu lực của issue (cùng transaction).
          if (repository.getIssue(stamp.nodeId)) {
            repository.saveProjectIssue({ projectId, issueId: stamp.nodeId, closed: again.closedHere, onBoard: true });
            repository.setIssueClosed(stamp.nodeId, again.closed);
          }
          if (events.length > 0) publisher.publish(events);
          return delta;
        });
        counts.newIssues += result.newIssues;
        counts.newComments += result.newComments;
        counts.edited += result.edited;
        counts.closedChanged += result.closedChanged;
      } catch {
        counts.failed++;
      }
    }
    unitOfWork.run(() => {
      // Chu kỳ thành công (OK/PARTIAL): issue có trong lần quét nằm trên board, issue vắng thì rời board (013a Q-3).
      repository.setOnBoard(projectId, scanIds);
      repository.markPolled(projectId, now());
    });
    return {
      status: counts.failed > 0 ? "PARTIAL" : "OK",
      stats: { ...baseStats, ...counts },
      ...(warn ? { warn } : {}),
      ms: ms(),
    };
  }
}

/** Hàng `project_issue` của project khác, theo issue. */
function otherBoardsByIssue(boards: readonly IssueBoard[], projectId: string): Map<string, IssueBoard[]> {
  const out = new Map<string, IssueBoard[]>();
  for (const b of boards) {
    if (b.projectId === projectId) continue;
    const list = out.get(b.issueId);
    if (list) list.push(b);
    else out.set(b.issueId, [b]);
  }
  return out;
}

/** Board khác được tính vào đóng hiệu lực: project đang theo dõi và issue còn nằm trên board. */
function countedBoards(boards: readonly IssueBoard[] | undefined): Array<{ closed: boolean }> {
  return (boards ?? []).filter((b) => b.projectActive && b.onBoard).map((b) => ({ closed: b.closed }));
}

function markOnly(projectId: string, id: string, ghUpdatedAt: string, closed: boolean): StoredIssue {
  return { id, projectId, ghUpdatedAt, closed, contentsLoaded: false, repo: null, number: null, url: null, assignees: null };
}

function warning(scan: ProjectScan, rule: CloseRule): PollWarning | undefined {
  if (rule.closedStatuses.length === 0) return undefined;
  if (scan.statusField === "missing") return "status_field_missing";
  if (scan.statusField === "not_single_select") return "status_field_not_single_select";
  return undefined;
}

interface ApplyInput {
  repository: TrackingRepository;
  decision: TrackingDecision;
  projectId: string;
  stamp: ProjectScan["issues"][number];
  previous: StoredIssue | undefined;
  snapshot: GitHubIssueSnapshot | undefined;
  events: DomainEvent[];
  delta: { newIssues: number; newComments: number; edited: number; closedChanged: number };
  occurredAt: string;
}

/** Ghi trạng thái và gom event của một issue; chạy trong transaction của issue đó. */
function apply(i: ApplyInput): void {
  const { repository, decision, projectId, stamp, previous, snapshot, events, delta, occurredAt } = i;
  switch (decision.kind) {
    case "store_closed":
      repository.saveIssue(markOnly(projectId, stamp.nodeId, stamp.updatedAt, true));
      delta.closedChanged++;
      return;
    case "skip_closed": {
      if (!previous) return;
      // `closed` (đóng hiệu lực) do `PollCycle` ghi sau `apply`.
      const newer = isAfter(stamp.updatedAt, previous.ghUpdatedAt);
      if (newer) {
        repository.saveIssue({ ...previous, ghUpdatedAt: laterTimestamp(previous.ghUpdatedAt, stamp.updatedAt) });
        delta.closedChanged++;
      }
      return;
    }
    case "unchanged":
      return;
    case "discover": {
      if (!snapshot) return;
      const contents = contentsOf(snapshot);
      repository.saveIssue(detailedIssue(projectId, snapshot, laterTimestamp(stamp.updatedAt, snapshot.updatedAt)));
      repository.upsertContents(snapshot.nodeId, contents);
      events.push(
        { type: "IssueDiscovered", projectId, issueId: snapshot.nodeId, occurredAt },
        { type: "ContentChanged", projectId, issueId: snapshot.nodeId, contentIds: contents.map((c) => c.id), reason: "new_issue", occurredAt },
      );
      delta.newIssues++;
      return;
    }
    case "refresh":
    case "refresh_silent": {
      if (!snapshot || !previous) return;
      const refreshed = refreshIssue({
        repository,
        previous,
        snapshot,
        observedUpdatedAt: stamp.updatedAt,
        closed: false,
        occurredAt,
        silent: decision.kind === "refresh_silent",
      });
      events.push(...refreshed.events);
      delta.newComments += refreshed.newComments;
      delta.edited += refreshed.edited;
      return;
    }
    case "baseline":
      return;
  }
}
