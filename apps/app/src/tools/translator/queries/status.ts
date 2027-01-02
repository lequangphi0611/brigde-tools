import type { BackupStatus } from "../../../shared/infrastructure/backup/backup-status.ts";
import type { BuildInfo } from "../../../shared/infrastructure/build-info.ts";
import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import type { EnvironmentChecks } from "../contexts/operations/application/environment-checks.ts";
import type { AiApiCheck, AiProviderName, ClaudeCliCheck, EnvironmentState, GitHubCheck } from "../contexts/operations/domain/environment-report.ts";
import { statusProblems, type StatusProblem } from "../contexts/operations/domain/status-problems.ts";
import type { ConfiguredProjects } from "../contexts/tracking/application/configured-projects.port.ts";
import type { PollRecordStore } from "../contexts/tracking/application/poll-record-store.port.ts";
import { boardScanInfo, type BoardScanInfo } from "./project-info.ts";
import { pollOverdue } from "../contexts/tracking/domain/poll-overdue.ts";
import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import type { PollRecordStatus, ProjectPollRecord } from "../contexts/tracking/domain/poll-record.ts";
import type { EngineRunRecordStore } from "../contexts/translation/application/engine-run-record-store.port.ts";
import type { TranslationJobRepository } from "../contexts/translation/application/translation-job-repository.port.ts";
import type { JobErrorCode } from "../contexts/translation/domain/translation-job.ts";
import type { EngineRunRecord } from "../contexts/translation/domain/engine-run-record.ts";
import type { TranslationProviderId } from "../contexts/translation/domain/translation-provider.ts";

/** Khối `environment` của `GET /api/status` và `POST /api/status/checks` (009). Không có stderr, `env`, hay nội dung issue. */
export interface EnvironmentView {
  readonly state: "never" | "checking" | "done";
  readonly checkedAt: string | null;
  readonly ghHost: string;
  readonly github: GitHubCheck | null;
  readonly claudeCli: ClaudeCliCheck | null;
  readonly claudeCliConfigPath: string;
  /** (072) Provider AI **hiện tại** (đọc mỗi request, không gọi mạng). */
  readonly aiProvider: AiProviderName;
  /** (072) Kết quả gọi thử LiteLLM của lần kiểm cuối nếu lần đó kiểm `anthropic-api`, ngược lại null. Chỉ mã (067 AC-18). */
  readonly aiApi: AiApiCheck | null;
  /** (072) Provider của lần kiểm cuối (null: chưa kiểm), để UI biết "chưa kiểm cho cách đang chọn". */
  readonly aiCheckedProvider: AiProviderName | null;
}

/** "Lần gọi model cuối" (009; 072: thêm provider, null với bản ghi trước 072). */
export interface EngineRunView {
  readonly at: string;
  readonly outcome: "ok" | JobErrorCode;
  readonly provider: TranslationProviderId | null;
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
  readonly scan: BoardScanInfo;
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
  readonly lastEngineRun: EngineRunView | null;
  readonly problems: readonly StatusProblem[];
  /** Đường dẫn file log (nhánh thật); null ở fake. */
  readonly logFile: string | null;
  /** Phiên bản đã cài (020a): `dev` = chạy từ mã nguồn, `unknown` = `build-info.json` hỏng. */
  readonly build: BuildInfo;
  /** Số đo luồng đẩy (052, D-10): số kết nối đang mở, request/giây trung bình 60 giây gần nhất. */
  readonly push: PushMetrics;
  /** (156) Lần sao lưu định kỳ gần nhất lỗi; null = không lỗi (kể cả chưa thử). */
  readonly backup: BackupStatus | null;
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
  /** (072) Provider AI hiện tại, do composition root cấp (setting `ai.provider`); đọc mỗi request, không gọi mạng. */
  readonly aiProvider: () => AiProviderName;
  /** (156) Trạng thái sao lưu do composition root cấp; đọc mỗi request. */
  readonly backupStatus: () => BackupStatus | null;
}

type LastPoll = ReturnType<StatusQueryDeps["pollRecords"]["last"]>;

const engineRunView = (r: EngineRunRecord): EngineRunView => ({ at: r.at, outcome: r.outcome, provider: r.provider ?? null });

/**
 * Read model (ADR-0013) của trang tình trạng và huy hiệu sidebar (009). Chỉ đọc: không bao giờ kích hoạt kiểm môi trường
 * (spawn) và không ghi. `problems` dùng chung hàm thuần `statusProblems` cho cả `get()` và `summary()`.
 */
export class StatusQuery {
  constructor(private readonly deps: StatusQueryDeps) {}

  private environmentView(env: EnvironmentState, aiProvider: AiProviderName): EnvironmentView {
    const { state, last } = env;
    const ai = last?.ai ?? null;
    return {
      state,
      checkedAt: last?.checkedAt ?? null,
      ghHost: this.deps.ghHost,
      github: last?.github ?? null,
      claudeCli: last?.claudeCli ?? null,
      claudeCliConfigPath: this.deps.claudeCliConfigPath,
      aiProvider,
      aiApi: ai?.provider === "anthropic-api" ? ai.api : null,
      aiCheckedProvider: ai?.provider ?? null,
    };
  }

  environment(): EnvironmentView {
    return this.environmentView(this.deps.environmentChecks.current(), this.deps.aiProvider());
  }

  summary(): StatusSummaryView {
    const lastPoll = this.deps.pollRecords.last();
    return { problems: this.problems(this.deps.environmentChecks.current(), this.deps.aiProvider(), lastPoll, this.overdue(lastPoll), this.deps.engineRuns.last(), this.deps.backupStatus()) };
  }

  get(): StatusView {
    const { deps } = this;
    // Mỗi nguồn đọc đúng một lần để `problems` và các phần khác của view nhất quán với nhau.
    const env = deps.environmentChecks.current();
    const aiProvider = deps.aiProvider();
    const lastPoll = deps.pollRecords.last();
    const engine = deps.engineRuns.last();
    const overdue = this.overdue(lastPoll);
    const backup = deps.backupStatus();
    const { counts, failedByReason } = deps.unitOfWork.run(() => ({ counts: deps.jobs.counts(), failedByReason: deps.jobs.failedCountsByReason() }));
    return {
      environment: this.environmentView(env, aiProvider),
      poll: {
        intervalMin: deps.pollIntervalMin,
        last: lastPoll,
        lastSuccessAt: deps.pollRecords.lastSuccessAt(),
        overdue,
        configured: this.configured(),
        projects: deps.tracking.listProjects().map((p) => ({ seq: p.seq, title: p.title, owner: p.owner, ownerType: p.ownerType, number: p.number, last: p.lastPoll, scan: boardScanInfo(p) })),
      },
      queue: { queued: counts.queued, running: counts.running, failed: counts.failed, failedByReason },
      lastEngineRun: engine ? engineRunView(engine) : null,
      problems: this.problems(env, aiProvider, lastPoll, overdue, engine, backup),
      logFile: deps.logFile,
      build: deps.buildInfo(),
      push: deps.pushMetrics(),
      backup,
    };
  }

  private configured(): boolean {
    return this.deps.configuredProjects.list().length > 0;
  }

  /**
   * (018) Bản ghi vòng quét còn nói lên lỗi hay trễ không, và trễ tính từ lúc nào. Tạm dừng hết thì vòng poll trống: không lỗi, không trễ. Mọi board đều được
   * quét lại sau bản ghi cuối (ghi lúc hết vòng) thì bản ghi là của trước khi dừng: bỏ qua, tính trễ từ lần bấm sớm nhất.
   */
  private watch(lastPoll: LastPoll): { readonly scanning: boolean; readonly lastPoll: LastPoll; readonly since: string | null } {
    const scanned = this.deps.configuredProjects.list().filter((p) => !p.paused);
    const resumed = scanned.flatMap((p) => (p.resumedAt !== undefined && (lastPoll === null || Date.parse(lastPoll.finishedAt) < Date.parse(p.resumedAt)) ? p.resumedAt : []));
    if (scanned.length === 0 || resumed.length < scanned.length) return { scanning: scanned.length > 0, lastPoll, since: lastPoll?.finishedAt ?? null };
    return { scanning: true, lastPoll: null, since: resumed.sort()[0]! };
  }

  private overdue(lastPoll: LastPoll): boolean {
    const { scanning, since } = this.watch(lastPoll);
    return scanning && pollOverdue(since, this.deps.pollIntervalMin, this.deps.clock.now().toISOString());
  }

  private problems(
    environment: EnvironmentState,
    aiProvider: AiProviderName,
    lastPoll: LastPoll,
    pollOverdue: boolean,
    lastEngineRun: ReturnType<StatusQueryDeps["engineRuns"]["last"]>,
    backup: BackupStatus | null,
  ): StatusProblem[] {
    const watch = this.watch(lastPoll);
    return statusProblems({ environment, aiProvider, lastPoll: watch.lastPoll, pollOverdue, pollConfigured: watch.scanning, lastEngineRun, backupFailed: backup !== null });
  }
}
