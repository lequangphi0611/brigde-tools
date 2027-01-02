import type { BoardScanPaused, PausedIssuesReleased } from "../../../shared/events/tracking-events.ts";
import type { TranslationJobRepository } from "./translation-job-repository.port.ts";

/** Giữ job của issue không còn board nào quét, và thả khi issue được quét lại (018, ADR-0088). Chạy trong transaction của Tracking, chỉ ghi DB. */
export class HoldJobsOnBoardScan {
  constructor(private readonly jobs: TranslationJobRepository) {}

  paused = (event: BoardScanPaused): void => {
    this.jobs.hold(event.issueIds);
  };

  released = (event: PausedIssuesReleased): void => {
    this.jobs.release(event.issueIds, event.occurredAt);
  };
}
