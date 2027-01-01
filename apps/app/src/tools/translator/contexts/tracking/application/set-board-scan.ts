import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { DomainEventPublisher } from "../../../../../shared/ports/domain-event-publisher.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { issuesNobodyScans, pauseScan, resumeScan, type BoardScan } from "../domain/board-scan.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export type SetBoardScanResult =
  /** `changed: false`: board đã ở đúng trạng thái đó, không ghi gì. */
  | { readonly kind: "ok"; readonly seq: number; readonly scan: BoardScan; readonly changed: boolean }
  /** Không có board đang theo dõi với `seq` này. */
  | { readonly kind: "project_not_found" };

/**
 * Tạm dừng quét hoặc quét lại một board (018, ADR-0088), chỉ admin, mọi nguồn kể cả `config`. Tạm dừng phát `BoardScanPaused` với các issue
 * không còn board nào quét, để Translation giữ job. Quét lại chỉ đổi trạng thái: `PollCycle` quét bù rồi mới phát `PausedIssuesReleased`.
 */
export class SetBoardScan {
  constructor(private readonly deps: { repository: TrackingRepository; unitOfWork: UnitOfWork; publisher: DomainEventPublisher; clock: Clock }) {}

  run(seq: number, paused: boolean, userId: number): SetBoardScanResult {
    const { repository, unitOfWork, publisher, clock } = this.deps;
    return unitOfWork.run((): SetBoardScanResult => {
      const project = repository.listProjects().find((p) => p.seq === seq);
      if (!project) return { kind: "project_not_found" };
      const at = clock.now().toISOString();
      const scan = paused ? pauseScan(project.scan, userId, at) : resumeScan(project.scan, at);
      if (scan === project.scan) return { kind: "ok", seq, scan, changed: false };
      repository.saveBoardScan(project.id, scan);
      if (paused) {
        const issueIds = issuesNobodyScans(project.id, repository.listBoardsOf(repository.listIssues(project.id).map((i) => i.id)));
        publisher.publish([{ type: "BoardScanPaused", projectId: project.id, issueIds, occurredAt: at }]);
      }
      return { kind: "ok", seq, scan, changed: true };
    });
  }
}
