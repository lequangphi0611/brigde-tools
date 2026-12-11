import type { BuildInfo } from "../../../shared/infrastructure/build-info.ts";
import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import type { EnvironmentChecks } from "../contexts/operations/application/environment-checks.ts";
import type { ClaudeCliCheck, EnvironmentState, GitHubCheck } from "../contexts/operations/domain/environment-report.ts";
import { statusProblems, type StatusProblem } from "../contexts/operations/domain/status-problems.ts";
import type { ConfiguredProjects } from "../contexts/tracking/application/configured-projects.port.ts";
import type { PollRecordStore } from "../contexts/tracking/application/poll-record-store.port.ts";
import { pollOverdue } from "../contexts/tracking/domain/poll-overdue.ts";
import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import type { PollRecordStatus, ProjectPollRecord } from "../contexts/tracking/domain/poll-record.ts";
import type { EngineRunRecordStore } from "../contexts/translation/application/engine-run-record-store.port.ts";
import type { TranslationJobRepository } from "../contexts/translation/application/translation-job-repository.port.ts";
import type { JobErrorCode } from "../contexts/translation/domain/translation-job.ts";

/** Khối `environment` của `GET /api/status` và `POST /api/status/checks` (009). Không có stderr, `env`, hay nội dung issue. */
export interface EnvironmentView {
  readonly state: "never" | "checking" | "done";
  readonly checkedAt: string | null;
  readonly ghHost: string;
  readonly github: GitHubCheck | null;
  readonly claudeCli: ClaudeCliCheck | null;
  readonly claudeCliConfigPath: string;
}

/** Một project đang theo dõi trên `/status` (013a): số hiệu để tra `[poll] … project=<seq>` trong log. */
export interface PollProjectView {
  readonly seq: number;
  /** `ProjectV2.title`; null = chưa lấy được (chưa poll lần nào). */
  readonly title: string | null;
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
  readonly last: ProjectPollRecord | null;
}

/** DTO của trang tình trạng (009); JSON của `GET /api/status` đúng hình này. */
export interface StatusView {
  readonly environment: EnvironmentView;
  readonly poll: {
    readonly intervalMin: number;
    readonly last: { readonly finishedAt: string; readonly status: PollRecordStatus; readonly reason?: string } | null;
    readonly lastSuccessAt: string | null;
    readonly overdue: boolean;
    /** Có project đã cấu hình (022); `false` → bản ghi poll cũ không còn ý nghĩa, không trễ, không báo lỗi poll. */
    readonly configured: boolean;
    /** Project đang theo dõi theo `seq` (013a). */
    readonly projects: readonly PollProjectView[];
  };
  readonly queue: {
    readonly queued: number;
    readonly running: number;
    readonly failed: number;
    readonly failedByReason: Partial<Record<JobErrorCode, number>>;
  };
  readonly lastEngineRun: { readonly at: string; readonly outcome: "ok" | JobErrorCode } | null;
  readonly problems: readonly StatusProblem[];
  /** Đường dẫn file log (nhánh thật); null ở fake. */
  readonly logFile: string | null;
  /** Phiên bản đã cài (020a): `dev` = chạy từ mã nguồn, `unknown` = `build-info.json` hỏng. */
  readonly build: BuildInfo;
  /** Số đo luồng đẩy (052, D-10): số kết nối đang mở, request/giây trung bình 60 giây gần nhất. */
  readonly push: PushMetrics;
}

/** Số đo của luồng đẩy, do composition root cấp (tool không import `server/`). */
export interface PushMetrics {
  readonly connections: number;
  readonly requestsPerSecond: number;
}

export interface StatusSummaryView {
  readonly problems: readonly StatusProblem[];
}

export interface StatusQueryDeps {
  readonly environmentChecks: Pick<EnvironmentChecks, "current">;
  readonly pollRecords: PollRecordStore;
  readonly configuredProjects: ConfiguredProjects;
  /** Nguồn tên project + bản ghi poll theo project (013a). */
  readonly tracking: Pick<TrackingRepository, "listProjects">;
  readonly engineRuns: EngineRunRecordStore;
  readonly jobs: Pick<TranslationJobRepository, "counts" | "failedCountsByReason">;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly pollIntervalMin: number;
  readonly ghHost: string;
  readonly claudeCliConfigPath: string;
  readonly logFile: string | null;
  /** Thông tin bản dựng (020a); hàm để harness đổi được giữa các request. */
  readonly buildInfo: () => BuildInfo;
  /** Số đo luồng đẩy (052); hàm để đọc mới mỗi request. */
  readonly pushMetrics: () => PushMetrics;
}

/**
 * Read model (ADR-0013) của trang tình trạng và huy hiệu sidebar (009). Chỉ đọc: không bao giờ kích hoạt kiểm môi trường
 * (spawn) và không ghi. `problems` dùng chung hàm thuần `statusProblems` cho cả `get()` và `summary()`.
 */
export class StatusQuery {
  constructor(private readonly deps: StatusQueryDeps) {}

  private environmentView(env: EnvironmentState): EnvironmentView {
    const { state, last } = env;
    return {
      state,
      checkedAt: last?.checkedAt ?? null,
      ghHost: this.deps.ghHost,
      github: last?.github ?? null,
      claudeCli: last?.claudeCli ?? null,
      claudeCliConfigPath: this.deps.claudeCliConfigPath,
    };
  }

  environment(): EnvironmentView {
    return this.environmentView(this.deps.environmentChecks.current());
  }

  summary(): StatusSummaryView {
    const lastPoll = this.deps.pollRecords.last();
    return { problems: this.problems(this.deps.environmentChecks.current(), lastPoll, this.overdue(lastPoll), this.deps.engineRuns.last()) };
  }

  get(): StatusView {
    const { deps } = this;
    // Mỗi nguồn đọc đúng một lần để `problems` và các phần khác của view nhất quán với nhau.
    const env = deps.environmentChecks.current();
    const lastPoll = deps.pollRecords.last();
    const engine = deps.engineRuns.last();
    const overdue = this.overdue(lastPoll);
    const { counts, failedByReason } = deps.unitOfWork.run(() => ({ counts: deps.jobs.counts(), failedByReason: deps.jobs.failedCountsByReason() }));
    return {
      environment: this.environmentView(env),
      poll: {
        intervalMin: deps.pollIntervalMin,
        last: lastPoll,
        lastSuccessAt: deps.pollRecords.lastSuccessAt(),
        overdue,
        configured: this.configured(),
        projects: deps.tracking.listProjects().map((p) => ({ seq: p.seq, title: p.title, owner: p.owner, ownerType: p.ownerType, number: p.number, last: p.lastPoll })),
      },
      queue: { queued: counts.queued, running: counts.running, failed: counts.failed, failedByReason },
      lastEngineRun: engine,
      problems: this.problems(env, lastPoll, overdue, engine),
      logFile: deps.logFile,
      build: deps.buildInfo(),
      push: deps.pushMetrics(),
    };
  }

  private configured(): boolean {
    return this.deps.configuredProjects.list().length > 0;
  }

  private overdue(lastPoll: ReturnType<StatusQueryDeps["pollRecords"]["last"]>): boolean {
    if (!this.configured()) return false;
    return pollOverdue(lastPoll?.finishedAt ?? null, this.deps.pollIntervalMin, this.deps.clock.now().toISOString());
  }

  private problems(
    environment: EnvironmentState,
    lastPoll: ReturnType<StatusQueryDeps["pollRecords"]["last"]>,
    pollOverdue: boolean,
    lastEngineRun: ReturnType<StatusQueryDeps["engineRuns"]["last"]>,
  ): StatusProblem[] {
    // Provider hiện tại (072) nối vào ở bước read model: tạm thời `claude-cli` (như 009).
    return statusProblems({ environment, aiProvider: "claude-cli", lastPoll, pollOverdue, pollConfigured: this.configured(), lastEngineRun });
  }
}
