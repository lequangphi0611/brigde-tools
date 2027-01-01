import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { ActiveProject, ConfiguredProjects } from "./configured-projects.port.ts";
import type { PollReport, PollRoundReport, ProjectPollReport } from "./poll-report.ts";

export interface PollRoundDeps {
  readonly projects: ConfiguredProjects;
  /** Dựng chu kỳ cho một project (thường `new PollCycle({ …, project })`); mỗi vòng dựng mới. */
  readonly createCycle: (project: ActiveProject) => { run(): Promise<PollReport> };
  readonly clock: Clock;
}

/** 120a: `SKIP` (project vừa gỡ) nhẹ nhất, không phải lỗi; vòng chỉ có `SKIP` thì gốc là `SKIP`. */
const SEVERITY: Record<PollReport["status"], number> = { SKIP: -1, OK: 0, BASELINE: 1, PARTIAL: 2, FAIL: 3 };

const EMPTY_STATS = {
  issues: 0, closed: 0, skipped: { pullRequest: 0, draftIssue: 0, inaccessible: 0 }, pages: 0, subIssuePages: 0, details: 0,
  missing: 0, newIssues: 0, newComments: 0, edited: 0, closedChanged: 0, failed: 0,
} as const;

/**
 * Vòng poll (013a, ADR-0021): đọc project đang theo dõi (theo `seq`) mỗi đầu vòng, chạy chu kỳ từng project tuần tự, bỏ qua project tạm dừng quét, project chờ quét bù xếp cuối (018).
 * Lỗi của một project (kể cả ném lỗi lạ) chỉ làm project đó FAIL. Gọi `run()` khi đang chạy thì nhận kết quả vòng đó.
 */
export class PollRound {
  private inFlight: Promise<PollRoundReport> | null = null;

  constructor(private readonly deps: PollRoundDeps) {}

  run(): Promise<PollRoundReport> {
    if (this.inFlight) return this.inFlight;
    const running = this.runOnce().finally(() => {
      this.inFlight = null;
    });
    this.inFlight = running;
    return running;
  }

  private async runOnce(): Promise<PollRoundReport> {
    const { projects, createCycle, clock } = this.deps;
    const entries: ProjectPollReport[] = [];
    // 018: board chờ quét bù quét sau cùng, để issue nằm chung được board vẫn quét thấy trước và báo như thường.
    const turns = projects.list().filter((p) => !p.paused);
    for (const project of [...turns.filter((p) => p.catchingUpSince === undefined), ...turns.filter((p) => p.catchingUpSince !== undefined)]) {
      let report: PollReport;
      try {
        report = await createCycle(project).run();
      } catch {
        report = { status: "FAIL", cause: { type: "internal" } };
      }
      entries.push({ seq: project.seq, projectId: project.id, finishedAt: clock.now().toISOString(), report });
    }
    return summarize(entries);
  }
}

/** Trạng thái "nặng" nhất của vòng; không có project thì OK rỗng. */
function summarize(entries: readonly ProjectPollReport[]): PollRoundReport {
  let head: ProjectPollReport | undefined;
  for (const e of entries) if (head === undefined || SEVERITY[e.report.status] > SEVERITY[head.report.status]) head = e;
  const base: PollReport = head ? head.report : { status: "OK", stats: EMPTY_STATS, ms: 0 };
  return { ...base, projects: entries };
}
