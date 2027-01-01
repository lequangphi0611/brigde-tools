import type { DomainEvent } from "../../../../../shared/events/domain-event.ts";
import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { DomainEventPublisher } from "../../../../../shared/ports/domain-event-publisher.port.ts";
import {
  GitHubFailure,
  type GitHubGateway,
  type GitHubIssueSnapshot,
  type ProjectRef,
  type ProjectScan,
} from "../../../shared/ports/github-gateway.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { assigneeChange, removedAssignees, sameAssigneeSet, type AssigneeSet } from "../domain/assignee-change.ts";
import { scanStatusField, type CloseRule } from "../domain/close-rule.ts";
import { contentsOf } from "../domain/diff-contents.ts";
import { baselineWrite } from "../domain/baseline-write.ts";
import { caughtUpScan, onlyOnPausedBoards } from "../domain/board-scan.ts";
import { sameRelations } from "../domain/issue-relations.ts";
import { effectiveClosed } from "../domain/effective-closed.ts";
import { sameLabelSet, trackedProjectId, type IssueBoard, type StoredIssue, type TrackedProject } from "../domain/issue.ts";
import { isAfter, laterTimestamp } from "../domain/timestamps.ts";
import { needsDetails, trackingDecision, type TrackingDecision } from "../domain/tracking-decision.ts";
import type { IssueAssigneesChanged } from "../../../shared/events/tracking-events.ts";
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
    // 018: bị tạm dừng trong lúc vòng quét đang ở board trước: khỏi gọi GitHub.
    if (existing?.scan.state === "paused") return { status: "SKIP", reason: "paused", ms: ms() };

    // Pha bất đồng bộ (không ghi gì): quét rồi lấy chi tiết.
    const scan = await github.scanProject(project, { statusField: scanStatusField(project), assignees: true, relations: true, labels: true });
    const scanIds = scan.issues.map((s) => s.nodeId);
    // 013a: stored và board khác đọc theo lô, trên toàn app (issue có thể do project khác lưu).
    const stored = repository.getIssues(scanIds);
    const boards = splitBoards(repository.listBoardsOf(scanIds), projectId);
    const originBaselinedAt = (row: StoredIssue | undefined): string | null | undefined => (row ? repository.getProject(row.projectId)?.baselinedAt : undefined);
    // 105 (D-2): tập assignee đã lưu, để biết issue chỉ có mốc vừa được assign (lấy chi tiết im lặng).
    const assigneeSets = repository.getAssigneeSets(scanIds);
    const planned = scan.issues
      .map((stamp) => {
        const added = assigneesAdded(assigneeSets.get(stamp.nodeId), stamp.assignees);
        return {
          stamp,
          assigneesAdded: added,
          decision: trackingDecision({
            stamp,
            stored: stored.get(stamp.nodeId),
            closeRule: project,
            baselined,
            otherBoards: countedBoards(boards.others.get(stamp.nodeId)),
            onThisBoard: boards.mine.has(stamp.nodeId),
            originBaselinedAt: originBaselinedAt(stored.get(stamp.nodeId)),
            assigneesAdded: added,
            pausedAt: existing?.scan.pausedAt,
          }),
        };
      })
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
      subIssuePages: scan.subIssuePages,
      details: ids.length,
    };
    const warn = warning(scan, project);
    const now = () => clock.now().toISOString();

    // Pha ghi (đồng bộ).
    // Hàng project do `SyncConfiguredProjects` tạo; thiếu là lỗi lập trình (không tự chèn ở đây).
    const ensured = repository.getProject(projectId);
    if (!ensured) throw new Error(`project_not_found:${projectId}`);
    // 120a (ADR-0056 QĐ 4): đọc lại sau mọi `await`: project vừa bị gỡ/bỏ thì không ghi gì (không issue, thẻ, mốc, `markPolled`, event).
    // Gỡ rồi thêm lại trong lúc chờ: `removedAt` đã null nhưng mốc đọc lúc đầu chu kỳ đã mất (`baselinedAt` null) → cũng bỏ qua,
    // để vòng sau lấy mốc lại (thêm lại sạch), không coi issue vừa xoá là issue mới.
    // Pha ghi đồng bộ, một luồng, nên một lần đọc là đủ.
    if (ensured.removedAt !== null || (baselined && ensured.baselinedAt === null)) return { status: "SKIP", reason: "removed", ms: ms() };
    // 018: vừa bị tạm dừng trong lúc chờ GitHub: bỏ cả lần quét này, vòng quét bù sau sẽ thấy lại.
    if (ensured.scan.state === "paused") return { status: "SKIP", reason: "paused", ms: ms() };
    const catchUp = ensured.scan.state === "catching_up";
    if (scan.title !== null && scan.title !== ensured.title) repository.setProjectTitle(projectId, scan.title);
    if (!baselined) {
      unitOfWork.run(() => {
        const at = now();
        // Đọc lại trong transaction: project khác có thể vừa ghi issue (013a Q-5).
        const current = repository.getIssues(scanIds);
        const inTx = splitBoards(repository.listBoardsOf(scanIds), projectId);
        for (const { stamp, decision } of planned) {
          const id = stamp.nodeId;
          const row = current.get(id);
          const mine = inTx.others.get(id);
          const write = baselineWrite(row, (mine ?? []).some((b) => b.projectActive && b.onBoard && b.projectBaselined));
          const closed = effectiveClosed(decision.closedHere, countedBoards(mine));
          if (write === "insert_mark") repository.saveIssue(markOnly(projectId, id, stamp.updatedAt, closed));
          else if (write === "advance_mark" && row) repository.saveIssue({ ...row, ghUpdatedAt: laterTimestamp(row.ghUpdatedAt, stamp.updatedAt), closed });
          // 229: mọi nhánh đều qua đây để "Đóng từ lúc" được ghi hoặc xoá theo trạng thái mới.
          repository.setIssueClosed(id, closed, at);
          repository.saveProjectIssue({ projectId, issueId: id, closed: decision.closedHere, onBoard: true, status: statusOf(stamp) });
        }
        repository.setOnBoard(projectId, scanIds);
        recordIssueCards(repository, scan.issues);
        // 054a: quan hệ cha/con của lần quét (lần quan sát đầu), không event.
        recordRelations(repository, scan.issues);
        // 105: chu kỳ lấy mốc chỉ ghi tập assignee (lần quan sát đầu), không phát event.
        recordAssigneeSets(repository, scan.issues, now(), null, new Set());
        // 135: tập label của lần quét (lần quan sát đầu), không event.
        recordLabelSets(repository, scan.issues, now());
        repository.markBaselined(projectId, now());
        this.announceScanned(ensured, scanIds, now());
      });
      repository.markPolled(projectId, now());
      return { status: "BASELINE", stats: { ...baseStats, ...counts }, ...(catchUp ? { catchUp } : {}), ...(warn ? { warn } : {}), ms: ms() };
    }

    // 105: issue `refresh_silent` chưa tải được (thiếu chi tiết hoặc transaction lỗi) → không lưu tập assignee, không phát
    // event; vòng sau so lại tập cũ nên thử tải lại (tránh dấu "vừa được assign" cho issue chỉ có mốc, không có title).
    const silentNotLoaded = new Set<string>();
    for (const { stamp, decision, assigneesAdded: plannedAdded } of planned) {
      const snapshot = snapshots.get(stamp.nodeId);
      if (needsDetails(decision.kind) && !snapshot) {
        counts.missing++;
        if (decision.kind === "refresh_silent") silentNotLoaded.add(stamp.nodeId);
        // Thiếu chi tiết vẫn ghi hàng thành viên của issue đã có trong DB (013a).
        // Riêng `discover` (bù hoặc mới) thì không: tạo hàng của project này sẽ khiến vòng sau coi như đã phát hiện.
        if (decision.kind !== "discover") {
          try {
            unitOfWork.run(() => recordMembership(repository, projectId, stamp, decision.closedHere, now()));
          } catch {
            counts.failed++;
          }
        }
        continue;
      }
      try {
        const result = unitOfWork.run(() => {
          // Đọc lại trong transaction: nếu chu kỳ khác đã xử lý issue này thì bỏ qua (không phát event trùng, ADR-0011).
          const current = repository.getIssue(stamp.nodeId);
          const fresh = splitBoards(repository.listBoardsOf([stamp.nodeId]), projectId);
          const others = countedBoards(fresh.others.get(stamp.nodeId));
          const again = trackingDecision({
            stamp,
            stored: current,
            closeRule: project,
            baselined: true,
            otherBoards: others,
            onThisBoard: fresh.mine.has(stamp.nodeId),
            originBaselinedAt: originBaselinedAt(current),
            // Chỉ đọc lại tập assignee khi quyết định có thể phụ thuộc vào nó (tải im lặng).
            assigneesAdded:
              decision.kind === "refresh_silent"
                ? assigneesAdded(repository.getAssigneeSets([stamp.nodeId]).get(stamp.nodeId), stamp.assignees)
                : plannedAdded,
            pausedAt: ensured.scan.pausedAt,
          });
          if (again.kind !== decision.kind) {
            if (decision.kind !== "discover") recordMembership(repository, projectId, stamp, again.closedHere, now());
            return { newIssues: 0, newComments: 0, edited: 0, closedChanged: 0 };
          }
          const events: DomainEvent[] = [];
          const delta = { newIssues: 0, newComments: 0, edited: 0, closedChanged: 0 };
          apply({ repository, decision: again, projectId, stamp, previous: current, snapshot, events, delta, occurredAt: now(), heldByOthers: (fresh.others.get(stamp.nodeId) ?? []).some((b) => b.projectActive && b.onBoard) });
          // 013a: hàng project_issue và đóng hiệu lực của issue (cùng transaction; chỉ ghi khi khác).
          recordMembership(repository, projectId, stamp, again.closedHere, now());
          // 018: `discover` ở vòng quét bù luôn là dịch bù: chưa board nào báo issue này.
          const silent = catchUp && (again.kind === "discover" || !openElsewhere(others));
          if (events.length > 0) publisher.publish(silent ? events.map(asCatchUp) : events);
          return delta;
        });
        counts.newIssues += result.newIssues;
        counts.newComments += result.newComments;
        counts.edited += result.edited;
        counts.closedChanged += result.closedChanged;
      } catch {
        counts.failed++;
        if (decision.kind === "refresh_silent") silentNotLoaded.add(stamp.nodeId);
      }
    }
    unitOfWork.run(() => {
      // Chu kỳ thành công (OK/PARTIAL): issue có trong lần quét nằm trên board, issue vắng thì rời board (013a Q-3).
      repository.setOnBoard(projectId, scanIds);
      recordIssueCards(repository, scan.issues);
      // 054a (D-5): quan hệ cha/con đổi thì thay, không event, không đổi mốc hay thẻ.
      recordRelations(repository, scan.issues);
      // 105 (D-1/D-2): ghi tập assignee đổi và phát `IssueAssigneesChanged` (handler ghi dấu "vừa được assign" cùng transaction).
      const changed: IssueAssigneesChanged[] = [];
      recordAssigneeSets(repository, scan.issues, now(), changed, silentNotLoaded);
      // 018: ai được assign lúc tạm dừng không bị báo dồn.
      const inTx = catchUp ? splitBoards(repository.listBoardsOf(changed.map((e) => e.issueId)), projectId).others : undefined;
      const events = inTx ? changed.filter((e) => openElsewhere(countedBoards(inTx.get(e.issueId)))) : changed;
      // 135: tập label đổi thì thay, không event, không đổi mốc hay thẻ.
      recordLabelSets(repository, scan.issues, now());
      if (events.length > 0) publisher.publish(events);
      this.announceScanned(ensured, scanIds, now());
      repository.markPolled(projectId, now());
    });
    return {
      status: counts.failed > 0 ? "PARTIAL" : "OK",
      stats: { ...baseStats, ...counts },
      ...(catchUp ? { catchUp } : {}),
      ...(warn ? { warn } : {}),
      ms: ms(),
    };
  }

  /**
   * 018: cuối vòng quét thành công, trong transaction của nó. Quét bù xong thì board về đang quét và issue của nó được thả job. Vòng thường
   * chỉ thả issue còn hàng ở một board không quét (kể cả board tạm dừng rồi bị bỏ khỏi file cấu hình): job có thể đã bị giữ từ trước khi issue tới board này.
   */
  private announceScanned(project: TrackedProject, scanIds: readonly string[], occurredAt: string): void {
    const { repository, publisher } = this.deps;
    let issueIds: string[];
    if (project.scan.state === "catching_up") {
      repository.saveBoardScan(project.id, caughtUpScan(project.scan));
      // Issue đã rời board này mà chỉ còn ở một board tạm dừng khác thì vẫn giữ.
      const all = repository.listIssues(project.id).map((i) => i.id);
      const stillPaused = onlyOnPausedBoards(repository.listBoardsOf(all));
      issueIds = all.filter((id) => !stillPaused.has(id));
    } else {
      if (repository.listAllProjects().every((p) => p.scan.state === "on")) return;
      issueIds = [...new Set(repository.listBoardsOf(scanIds).filter((b) => b.onBoard && !b.projectScanned).map((b) => b.issueId))];
    }
    if (issueIds.length > 0) publisher.publish([{ type: "PausedIssuesReleased", projectId: project.id, issueIds, occurredAt }]);
  }
}

/** 018: issue đang mở trên một board khác vẫn quét và đã lấy mốc: board đó chưa từng ngừng báo, nên vòng quét bù của board này không được làm nó im lặng. */
const openElsewhere = (others: ReturnType<typeof countedBoards>): boolean => others.some((b) => !b.closed && b.baselined);

/** 018: nội dung đổi trong lúc tạm dừng vẫn được dịch, nhưng không báo (xem `ContentChangeReason`). */
function asCatchUp(event: DomainEvent): DomainEvent {
  return event.type === "ContentChanged" ? { ...event, reason: "catch_up" } : event;
}

/** Hàng `project_issue` của project đang quét (`mine`) và của project khác (`others`), theo issue. */
function splitBoards(boards: readonly IssueBoard[], projectId: string): { mine: Map<string, IssueBoard>; others: Map<string, IssueBoard[]> } {
  const mine = new Map<string, IssueBoard>();
  const others = new Map<string, IssueBoard[]>();
  for (const b of boards) {
    if (b.projectId === projectId) {
      mine.set(b.issueId, b);
      continue;
    }
    const list = others.get(b.issueId);
    if (list) list.push(b);
    else others.set(b.issueId, [b]);
  }
  return { mine, others };
}

/** 054a: Status trên board của stamp (tên option; `null` khi không đọc field hoặc item chưa có giá trị). */
function statusOf(stamp: ProjectScan["issues"][number]): string | null {
  return stamp.status?.name ?? null;
}

/**
 * Ghi hàng thành viên `project_issue` (`onBoard = true`, 054a: Status trên board) và đóng hiệu lực của issue đã có trong DB; chỉ ghi
 * khi khác giá trị đang có (tránh fsync thừa). Đọc board và issue mới trong transaction. Issue chưa lưu thì không làm gì.
 * `at` (229): "Đóng từ lúc" khi issue vừa thành đóng hiệu lực.
 */
function recordMembership(repository: TrackingRepository, projectId: string, stamp: ProjectScan["issues"][number], closedHere: boolean, at: string): void {
  const issueId = stamp.nodeId;
  const issue = repository.getIssue(issueId);
  if (!issue) return;
  const { mine, others } = splitBoards(repository.listBoardsOf([issueId]), projectId);
  const row = mine.get(issueId);
  const status = statusOf(stamp);
  if (!row || row.closed !== closedHere || !row.onBoard || row.status !== status) repository.saveProjectIssue({ projectId, issueId, closed: closedHere, onBoard: true, status });
  const closed = effectiveClosed(closedHere, countedBoards(others.get(issueId)));
  // 229: đang đóng mà chưa có "Đóng từ lúc" (vừa lưu ở `store_closed`) cũng phải ghi.
  if (issue.closed !== closed || (closed && issue.closedSince === undefined)) repository.setIssueClosed(issueId, closed, at);
}

/**
 * Ghi thẻ issue (023, ADR-0022) cho mọi issue của lần quét đã có hàng `issue` (đọc trong transaction); chỉ ghi khi chưa có
 * thẻ hoặc khác giá trị đang lưu. Không đụng hàng `issue`/`content`/`project_issue`, không phát event.
 */
function recordIssueCards(repository: TrackingRepository, stamps: readonly ProjectScan["issues"][number][]): void {
  const ids = stamps.map((s) => s.nodeId);
  const present = repository.getIssues(ids);
  const cards = repository.listIssueCards(ids);
  for (const stamp of stamps) {
    if (!present.has(stamp.nodeId)) continue;
    const next = { issueId: stamp.nodeId, repo: stamp.repo, number: stamp.number, url: stamp.url, title: stamp.title, ghUpdatedAt: stamp.updatedAt };
    const old = cards.get(stamp.nodeId);
    if (old && old.repo === next.repo && old.number === next.number && old.url === next.url && old.title === next.title && old.ghUpdatedAt === next.ghUpdatedAt) continue;
    repository.saveIssueCard(next);
  }
}

/**
 * 054a (D-5): ghi quan hệ cha/con của mọi issue trong lần quét đã có hàng `issue` (đọc trong transaction), chỉ khi khác bản đã lưu
 * (`sameRelations`). Stamp không có `relations` (không yêu cầu) thì bỏ qua. Không phát event, không đụng bảng khác.
 */
function recordRelations(repository: TrackingRepository, stamps: readonly ProjectScan["issues"][number][]): void {
  const ids = stamps.filter((s) => s.relations !== null).map((s) => s.nodeId);
  if (ids.length === 0) return;
  const present = repository.getIssues(ids);
  const stored = repository.getRelations(ids);
  for (const stamp of stamps) {
    if (stamp.relations === null || !present.has(stamp.nodeId)) continue;
    if (sameRelations(stored.get(stamp.nodeId), stamp.relations)) continue;
    repository.saveRelations(stamp.nodeId, stamp.relations);
  }
}

/**
 * 135 (D-2): ghi tập label của mọi issue trong lần quét đã có hàng `issue` (đọc trong transaction), chỉ khi khác bản đã lưu
 * (`sameLabelSet`: cùng tên theo cùng thứ tự, cùng `total`). Stamp không có `labels` (không yêu cầu) thì bỏ qua. Không event, không đụng bảng khác.
 */
function recordLabelSets(repository: TrackingRepository, stamps: readonly ProjectScan["issues"][number][], observedAt: string): void {
  const withLabels = stamps.filter((s) => s.labels !== undefined);
  if (withLabels.length === 0) return;
  const ids = withLabels.map((s) => s.nodeId);
  const present = repository.getIssues(ids);
  const stored = repository.getLabelSets(ids);
  for (const stamp of withLabels) {
    if (!stamp.labels || !present.has(stamp.nodeId)) continue;
    const next = { names: [...stamp.labels.names], total: stamp.labels.total };
    const previous = stored.get(stamp.nodeId);
    if (previous && sameLabelSet(previous, next)) continue;
    repository.saveLabelSet(stamp.nodeId, next, observedAt);
  }
}

/** 105 (D-2): lần quét có login được thêm so với tập đã lưu (lần quan sát đầu, tập bị cắt hay không yêu cầu assignees → `false`). */
function assigneesAdded(previous: AssigneeSet | undefined, next: AssigneeSet | null): boolean {
  return next !== null && assigneeChange(previous ?? null, next).added.length > 0;
}

/**
 * 105 (D-1): ghi tập assignee của mọi issue trong lần quét đã có hàng `issue` (đọc trong transaction), chỉ khi khác tập đã lưu
 * (khoá chữ thường, bỏ thứ tự, cùng `total`). `events = null` (chu kỳ lấy mốc): chỉ ghi. Ngược lại tập đã có mà đổi →
 * `IssueAssigneesChanged` (project gốc; `added` rỗng khi issue đóng hiệu lực). Lần quan sát đầu không phải thay đổi.
 * `skip`: issue `refresh_silent` chưa tải được trong chu kỳ này: giữ tập cũ, không event, để vòng sau thử lại.
 */
function recordAssigneeSets(
  repository: TrackingRepository,
  stamps: readonly ProjectScan["issues"][number][],
  occurredAt: string,
  events: IssueAssigneesChanged[] | null,
  skip: ReadonlySet<string>,
): void {
  const ids = stamps.map((s) => s.nodeId);
  const present = repository.getIssues(ids);
  const sets = repository.getAssigneeSets(ids);
  for (const stamp of stamps) {
    const next = stamp.assignees;
    const issue = present.get(stamp.nodeId);
    if (next === null || !issue || skip.has(stamp.nodeId)) continue;
    const previous = sets.get(stamp.nodeId);
    if (previous && sameAssigneeSet(previous, next)) continue;
    repository.saveAssigneeSet(stamp.nodeId, { logins: [...next.logins], total: next.total }, occurredAt);
    if (events === null || !previous) continue;
    events.push({
      type: "IssueAssigneesChanged",
      projectId: issue.projectId,
      issueId: stamp.nodeId,
      added: issue.closed ? [] : assigneeChange(previous, next).added,
      removed: removedAssignees(previous, next),
      occurredAt,
    });
  }
}

/** Board khác được tính vào đóng hiệu lực: project đang được quét (018: board tạm dừng thì trạng thái đóng đã cũ) và issue còn nằm trên board. */
function countedBoards(boards: readonly IssueBoard[] | undefined): Array<{ closed: boolean; baselined: boolean }> {
  return (boards ?? []).filter((b) => b.projectScanned && b.onBoard).map((b) => ({ closed: b.closed, baselined: b.projectBaselined }));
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
  /** Issue còn nằm trên board khác đang theo dõi (013a), kể cả board tạm dừng quét (018). */
  heldByOthers: boolean;
}

/** Ghi trạng thái và gom event của một issue; chạy trong transaction của issue đó. */
function apply(i: ApplyInput): void {
  const { repository, decision, projectId, stamp, previous, snapshot, events, delta, occurredAt, heldByOthers } = i;
  switch (decision.kind) {
    case "store_closed":
      repository.saveIssue(markOnly(projectId, stamp.nodeId, stamp.updatedAt, true));
      delta.closedChanged++;
      return;
    case "skip_closed": {
      if (!previous) return;
      // `closed` (đóng hiệu lực) do `PollCycle` ghi sau `apply`.
      // Còn board khác: không tiến mốc, vì board đó có thể đã mở lại + có comment trong cùng vòng mà chu kỳ của
      // nó (chạy sau) cần thấy (013a). Mốc đứng yên vô hại: lúc mở lại, `refresh` so nội dung.
      if (heldByOthers) return;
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
      // Event mang project gốc (ADR-0021 mục 5): khác `projectId` của chu kỳ ở ca discover bù.
      const origin = previous?.projectId ?? projectId;
      events.push(
        { type: "IssueDiscovered", projectId: origin, issueId: snapshot.nodeId, occurredAt },
        { type: "ContentChanged", projectId: origin, issueId: snapshot.nodeId, contentIds: contents.map((c) => c.id), reason: "new_issue", occurredAt },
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
