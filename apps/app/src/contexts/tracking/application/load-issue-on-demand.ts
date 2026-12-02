import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { DomainEventPublisher } from "../../../shared/ports/domain-event-publisher.port.ts";
import { GitHubFailure, type GitHubFailureReason, type GitHubGateway, type GitHubIssueSnapshot } from "../../../shared/ports/github-gateway.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { isListening } from "../domain/issue.ts";
import { parseIssueUrl } from "../domain/parse-issue-url.ts";
import { isAfter } from "../domain/timestamps.ts";
import { refreshIssue } from "./refresh-issue.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export type OpenIssueResult =
  | { readonly kind: "opened"; readonly issueId: string; /** Số `ContentChanged` đã phát (>0: bên gọi nên đánh thức worker dịch). */ readonly events: number }
  | { readonly kind: "invalid_url"; readonly reason: "invalid_url" | "wrong_host" | "not_issue_url" }
  | { readonly kind: "issue_not_found" }
  | { readonly kind: "issue_not_on_board" }
  | { readonly kind: "github_failed"; readonly reason: GitHubFailureReason };

export interface LoadIssueOnDemandDeps {
  readonly github: GitHubGateway;
  readonly repository: TrackingRepository;
  readonly unitOfWork: UnitOfWork;
  readonly publisher: DomainEventPublisher;
  readonly clock: Clock;
  /** `GH_HOST` (có cổng nếu cấu hình có cổng). */
  readonly host: string;
}

/**
 * Lấy chi tiết một issue theo yêu cầu, ngoài `PollCycle` (011, ADR-0018): `await` lấy snapshot ngoài transaction,
 * rồi một `UnitOfWork.run` đọc lại issue và áp đúng ngữ nghĩa `refresh` (dùng chung `refreshIssue`).
 * Không bao giờ `IssueDiscovered` / `new_issue`. Chỉ issue đã có trong bảng `issue` (đang nằm trên board).
 */
export class LoadIssueOnDemand {
  private readonly inFlight = new Map<string, Promise<GitHubIssueSnapshot | null>>();

  constructor(private readonly deps: LoadIssueOnDemandDeps) {}

  async open(url: string): Promise<OpenIssueResult> {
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
    const snap = snapshot;
    const { repository, unitOfWork, publisher, clock } = this.deps;
    return unitOfWork.run((): OpenIssueResult => {
      const current = repository.getIssue(snap.nodeId);
      if (!current) return { kind: "issue_not_on_board" };
      // Issue mở: poll đã tải (và đi tới mốc này hoặc xa hơn) trong lúc chờ GitHub thì không ghi đè.
      // Issue đóng: `skip_closed` chỉ tiến mốc, không ghi nội dung, nên mốc không nói gì về nội dung → luôn ghi (im lặng).
      if (!current.closed && current.contentsLoaded && !isAfter(snap.updatedAt, current.ghUpdatedAt)) return { kind: "opened", issueId: snap.nodeId, events: 0 };
      const refreshed = refreshIssue({
        repository,
        previous: current,
        snapshot: snap,
        observedUpdatedAt: snap.updatedAt,
        closed: current.closed,
        occurredAt: clock.now().toISOString(),
        silent: !isListening(current),
      });
      // Issue đóng, hoặc snapshot không mới hơn mốc: lưu im lặng (005b: comment lúc đóng không tính là mới).
      const silent = current.closed || !isAfter(snap.updatedAt, current.ghUpdatedAt);
      const events = silent ? [] : refreshed.events;
      if (events.length > 0) publisher.publish(events);
      return { kind: "opened", issueId: snap.nodeId, events: events.length };
    });
  }

  /** Lời gọi chồng cùng `repo#number` dùng chung một lần gọi GitHub. */
  private fetch(repo: string, number: number): Promise<GitHubIssueSnapshot | null> {
    const key = `${repo.toLowerCase()}#${number}`;
    const running = this.inFlight.get(key);
    if (running) return running;
    const started = this.deps.github.fetchIssueByNumber({ repo, number }).finally(() => {
      this.inFlight.delete(key);
    });
    this.inFlight.set(key, started);
    return started;
  }
}
