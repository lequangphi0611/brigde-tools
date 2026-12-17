import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import { aggregatePollRecord, type PollRecord, type ProjectPollRecord } from "../domain/poll-record.ts";
import type { PollRecordStore } from "./poll-record-store.port.ts";
import type { PollReport, PollRoundReport } from "./poll-report.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

/**
 * Bọc quanh `PollRound.run()` (dùng chung cho `PollScheduler` và `/__test__/poll`): ghi bản ghi poll theo project
 * (`ProjectPollRecord`, trên hàng project) và bản ghi gộp của vòng (`PollRecord`, 009) sau mỗi vòng. Vòng ném lỗi lạ
 * thì ghi FAIL `internal` rồi ném lại nguyên lỗi. Ghi lỗi thì nuốt: không làm hỏng vòng, không chặn các bản ghi khác.
 */
export class PollRecorder {
  constructor(
    private readonly deps: {
      readonly round: { run(): Promise<PollRoundReport> };
      readonly store: PollRecordStore;
      readonly projectRecords: Pick<TrackingRepository, "recordProjectPoll">;
      readonly clock: Clock;
    },
  ) {}

  run = async (): Promise<PollRoundReport> => {
    let report: PollRoundReport;
    try {
      report = await this.deps.round.run();
    } catch (e) {
      this.save({ finishedAt: this.deps.clock.now().toISOString(), status: "FAIL", reason: "internal" }, false);
      throw e;
    }
    if (report.projects.length === 0) return report;
    const records: ProjectPollRecord[] = [];
    for (const p of report.projects) {
      // 120a (ADR-0056 QĐ 4): chu kỳ bỏ qua (project vừa gỡ) không có bản ghi, không vào bản ghi gộp.
      if (p.report.status === "SKIP") continue;
      const record = toRecord(p.report, p.finishedAt);
      records.push(record);
      try {
        this.deps.projectRecords.recordProjectPoll(p.projectId, record);
      } catch {
        // bản ghi theo project không được làm hỏng vòng
      }
    }
    if (records.length === 0) return report;
    this.save(aggregatePollRecord(this.deps.clock.now().toISOString(), records), records.every((r) => r.status !== "FAIL"));
    return report;
  };

  private save(record: PollRecord, success: boolean): void {
    try {
      this.deps.store.record(record, success);
    } catch {
      // bản ghi không được làm hỏng vòng poll
    }
  }
}

function toRecord(report: Exclude<PollReport, { status: "SKIP" }>, finishedAt: string): ProjectPollRecord {
  if (report.status !== "FAIL") return { finishedAt, status: report.status };
  const { cause } = report;
  const reason = cause.type === "github" ? `github:${cause.reason}` : cause.type;
  return { finishedAt, status: "FAIL", reason };
}
