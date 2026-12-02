import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { PollRecord } from "../domain/poll-record.ts";
import type { PollRecordStore } from "./poll-record-store.port.ts";
import type { PollReport } from "./poll-report.ts";

/**
 * Bọc quanh `PollCycle.run()` (dùng chung cho `PollScheduler` và `/__test__/poll`): ghi `PollRecord`
 * sau mỗi chu kỳ, kể cả chu kỳ ném lỗi (ghi FAIL `internal` rồi ném lại nguyên lỗi).
 * Ghi lỗi thì nuốt: không làm hỏng chu kỳ.
 */
export class PollRecorder {
  constructor(
    private readonly deps: {
      readonly cycle: { run(): Promise<PollReport> };
      readonly store: PollRecordStore;
      readonly clock: Clock;
    },
  ) {}

  run = async (): Promise<PollReport> => {
    let report: PollReport;
    try {
      report = await this.deps.cycle.run();
    } catch (e) {
      this.save({ finishedAt: this.deps.clock.now().toISOString(), status: "FAIL", reason: "internal" }, false);
      throw e;
    }
    this.save(toRecord(report, this.deps.clock.now().toISOString()), report.status !== "FAIL");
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

function toRecord(report: PollReport, finishedAt: string): PollRecord {
  if (report.status !== "FAIL") return { finishedAt, status: report.status };
  const { cause } = report;
  const reason = cause.type === "github" ? `github:${cause.reason}` : cause.type;
  return { finishedAt, status: "FAIL", reason };
}
