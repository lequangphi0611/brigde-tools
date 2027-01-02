import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import { noExternalCalls, waitedCall, type ExternalCalls } from "../../../../../shared/ports/external-calls.port.ts";
import type { DomainEventPublisher } from "../../../../../shared/ports/domain-event-publisher.port.ts";
import { GitHubFailure, type GitHubFailureReason, type GitHubGateway, type GitHubIssueSnapshot, type IssueDetails } from "../../../shared/ports/github-gateway.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { isListening } from "../domain/issue.ts";
import { isIssueInScope } from "../domain/issue-scope.ts";
import { parseIssueUrl } from "../domain/parse-issue-url.ts";
import { isAfter } from "../domain/timestamps.ts";
import { refreshIssue } from "./refresh-issue.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export type OpenIssueResult =
  | { readonly kind: "opened"; readonly issueId: string; /** Số `ContentChanged` và `PausedIssuesReleased` đã phát (>0: bên gọi nên đánh thức worker dịch). */ readonly events: number }
  | { readonly kind: "invalid_url"; readonly reason: "invalid_url" | "wrong_host" | "not_issue_url" }
  | { readonly kind: "issue_not_found" }
  | { readonly kind: "issue_not_on_board" }
  /** (117) Phạm vi `only`: issue có trên board nhưng không trên board nào trong phạm vi. Không ghi, không event. */
  | { readonly kind: "out_of_scope" }
  | { readonly kind: "github_failed"; readonly reason: GitHubFailureReason };

/** Kết quả `load(issueId)` (023). */
export type LoadIssueResult =
  | { readonly kind: "opened"; readonly issueId: string; readonly events: number }
  | { readonly kind: "issue_not_found" }
  | { readonly kind: "issue_unavailable" }
  /** (117) Phạm vi `only`: issue ngoài phạm vi (kiểm trước khi gọi GitHub và lại trong transaction). Không ghi, không event. */
  | { readonly kind: "out_of_scope" }
  | { readonly kind: "github_failed"; readonly reason: GitHubFailureReason };

type ApplyResult = { readonly kind: "opened"; readonly issueId: string; readonly events: number } | { readonly kind: "issue_not_on_board" } | { readonly kind: "out_of_scope" };

export interface LoadIssueOnDemandDeps {
  readonly github: GitHubGateway;
  readonly repository: TrackingRepository;
  readonly unitOfWork: UnitOfWork;
  readonly publisher: DomainEventPublisher;
  readonly clock: Clock;
  /** `GH_HOST` (có cổng nếu cấu hình có cổng). */
  readonly host: string;
  /** (222) Người dùng chung lần gọi GitHub đang chạy cũng đang chờ GitHub. */
  readonly calls?: ExternalCalls;
}

/**
 * Lấy chi tiết một issue theo yêu cầu, ngoài `PollCycle` (011, ADR-0018): `await` lấy snapshot ngoài transaction,
 * rồi một `UnitOfWork.run` đọc lại issue và áp đúng ngữ nghĩa `refresh` (dùng chung `refreshIssue`).
 * Không bao giờ `IssueDiscovered` / `new_issue`. Chỉ issue đã có trong bảng `issue` (đang nằm trên board).
 * (117, ADR-0053 Bổ sung 117) Nhận phạm vi project của người gọi: phạm vi `only` thì issue ngoài phạm vi → `out_of_scope`, không ghi,
 * không event (kiểm trong transaction; `load` kiểm thêm trước khi gọi GitHub). Phạm vi `all` không đọc `listBoardsOf`.
 */
export class LoadIssueOnDemand {
  private readonly inFlight = new Map<string, Promise<GitHubIssueSnapshot | null>>();

  private readonly inFlightById = new Map<string, Promise<IssueDetails>>();

  constructor(private readonly deps: LoadIssueOnDemandDeps) {}

  async open(url: string, scope: ProjectScope): Promise<OpenIssueResult> {
    const parsed = parseIssueUrl(url, this.deps.host);
    if (!parsed.ok) return { kind: "invalid_url", reason: parsed.reason };
    let snapshot: GitHubIssueSnapshot | null;
    try {
      snapshot = await this.fetch(parsed.repo, parsed.number);
    } catch (e) {
      if (e instanceof GitHubFailure) return { kind: "github_failed", reason: e.reason };
      throw e;
    }
    if (snapshot === null) return { kind: "issue_not_found" };
    return this.apply(snapshot, scope);
  }

  /**
   * Tải nội dung theo node id (023, ADR-0022): `fetchIssueDetails([issueId])`, rồi cùng đoạn ghi với `open(url)`.
   * Issue phải đã có trong bảng `issue`; không bao giờ `IssueDiscovered` / `new_issue`. (117) Không có hàng `issue` → `issue_not_found`,
   * ngoài phạm vi → `out_of_scope`, cả hai không gọi GitHub.
   */
  async load(issueId: string, scope: ProjectScope): Promise<LoadIssueResult> {
    if (!this.deps.repository.getIssue(issueId)) return { kind: "issue_not_found" };
    if (!this.inScope(issueId, scope)) return { kind: "out_of_scope" };
    let details: IssueDetails;
    try {
      details = await this.fetchById(issueId);
    } catch (e) {
      if (e instanceof GitHubFailure) return { kind: "github_failed", reason: e.reason };
      throw e;
    }
    const snapshot = details.issues.find((s) => s.nodeId === issueId);
    if (!snapshot) return { kind: "issue_unavailable" };
    const result = this.apply(snapshot, scope);
    // `issue_not_on_board` không xảy ra: issue có hàng `issue` (kiểm ở trên) và không bị xoá.
    return result.kind === "issue_not_on_board" ? { kind: "issue_not_found" } : result;
  }

  /**
   * Phần sau khi có snapshot (dùng chung `open` và `load`): một `UnitOfWork`, đọc lại issue, kiểm lại phạm vi (117: board bị thu hồi /
   * issue rời board trong lúc chờ GitHub), `refreshIssue`, quy tắc im lặng.
   */
  private apply(snap: GitHubIssueSnapshot, scope: ProjectScope): ApplyResult {
    const { repository, unitOfWork, publisher, clock } = this.deps;
    return unitOfWork.run((): ApplyResult => {
      const current = repository.getIssue(snap.nodeId);
      if (!current) return { kind: "issue_not_on_board" };
      if (!this.inScope(snap.nodeId, scope)) return { kind: "out_of_scope" };
      const occurredAt = clock.now().toISOString();
      repository.setContentsFetched(snap.nodeId, occurredAt); // 230: vừa có người cần, đừng dọn lại ngay
      const cleaned = current.contentsCleanedAt !== undefined;
      // Issue mở: poll đã tải (và đi tới mốc này hoặc xa hơn) trong lúc chờ GitHub thì không ghi đè.
      // Issue đóng: `skip_closed` chỉ tiến mốc, không ghi nội dung, nên mốc không nói gì về nội dung → luôn ghi (im lặng).
      if (!current.closed && current.contentsLoaded && !cleaned && !isAfter(snap.updatedAt, current.ghUpdatedAt)) return { kind: "opened", issueId: snap.nodeId, events: this.release(snap.nodeId) };
      const refreshed = refreshIssue({
        repository,
        previous: current,
        snapshot: snap,
        observedUpdatedAt: snap.updatedAt,
        closed: current.closed,
        occurredAt,
        silent: !isListening(current),
      });
      // Issue đóng, hoặc snapshot không mới hơn mốc: lưu im lặng (005b: comment lúc đóng không tính là mới). 230: issue đã dọn mà đang mở thì dịch bù như poll.
      const silent = current.closed || (!cleaned && !isAfter(snap.updatedAt, current.ghUpdatedAt));
      const events = silent ? [] : refreshed.events;
      if (events.length > 0) publisher.publish(events);
      return { kind: "opened", issueId: snap.nodeId, events: events.length + this.release(snap.nodeId) };
    });
  }

  /** 018: người dùng tự đòi issue này, nên bản dịch đang giữ vì board tạm dừng được chạy. Trả số event đã phát. */
  private release(issueId: string): number {
    const { repository, publisher, clock } = this.deps;
    const project = repository.getIssue(issueId)?.projectId;
    const boards = repository.listBoardsOf([issueId]);
    // Gồm cả issue của board cấu hình đã bị bỏ khỏi file lúc tạm dừng; đang được quét thì job không bị giữ.
    if (project === undefined || boards.length === 0 || boards.some((b) => b.onBoard && b.projectScanned)) return 0;
    publisher.publish([{ type: "PausedIssuesReleased", projectId: project, issueIds: [issueId], occurredAt: clock.now().toISOString() }]);
    return 1;
  }

  /** Issue trong phạm vi (031, D-1; mẫu `issue-interest.ts`): phạm vi `all` không đọc `listBoardsOf`. */
  private inScope(issueId: string, scope: ProjectScope): boolean {
    return isIssueInScope(scope.kind === "all" ? [] : this.deps.repository.listBoardsOf([issueId]), scope);
  }

  /** Lời gọi chồng cùng node id dùng chung một lần gọi GitHub. */
  private fetchById(issueId: string): Promise<IssueDetails> {
    const running = this.inFlightById.get(issueId);
    if (running) return waitedCall(this.deps.calls ?? noExternalCalls, "github", "translator", () => running);
    const started = this.deps.github.fetchIssueDetails([issueId]).finally(() => {
      this.inFlightById.delete(issueId);
    });
    this.inFlightById.set(issueId, started);
    return started;
  }

  /** Lời gọi chồng cùng `repo#number` dùng chung một lần gọi GitHub. */
  private fetch(repo: string, number: number): Promise<GitHubIssueSnapshot | null> {
    const key = `${repo.toLowerCase()}#${number}`;
    const running = this.inFlight.get(key);
    if (running) return waitedCall(this.deps.calls ?? noExternalCalls, "github", "translator", () => running);
    const started = this.deps.github.fetchIssueByNumber({ repo, number }).finally(() => {
      this.inFlight.delete(key);
    });
    this.inFlight.set(key, started);
    return started;
  }
}
