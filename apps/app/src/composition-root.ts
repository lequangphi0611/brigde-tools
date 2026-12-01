import path from "node:path";
import {
  CachingTranslator,
  ClaudeCliTranslator,
  FakeTranslator,
  claudeCliEngineVersion,
  type CachingObserver,
  type Translator,
} from "@app/core-translate";
import { systemClock, type Clock } from "./shared/ports/clock.port.ts";
import type { GitHubGateway } from "./shared/ports/github-gateway.port.ts";
import type { Notifier } from "./shared/ports/notifier.port.ts";
import { openAppStorage } from "./shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "./shared/infrastructure/sqlite/open-database.ts";
import { SqliteSettingStore } from "./shared/infrastructure/sqlite/sqlite-setting-store.ts";
import type { SettingStore } from "./shared/ports/setting-store.port.ts";
import { SqliteTranslationCache } from "./contexts/translation/infrastructure/sqlite-translation-cache.ts";
import { InProcessEventBus } from "./shared/infrastructure/events/in-process-event-bus.ts";
import { classifyStorageFailure } from "./shared/infrastructure/sqlite/storage-error.ts";
import { SqliteUnitOfWork } from "./shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { PollCycle, type PollProjectConfig } from "./contexts/tracking/application/poll-cycle.ts";
import { SqliteTrackingRepository } from "./contexts/tracking/infrastructure/sqlite-tracking-repository.ts";
import { ControllableClock, FakeGitHub, RecordingNotifier } from "./test-harness/fakes.ts";
import type { AppConfig } from "./shared/infrastructure/app-config.ts";
import { GhCliGateway } from "./contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.ts";
import type { GhCliConfig } from "./contexts/tracking/infrastructure/gh-cli/gh-cli-runner.ts";
import { PollScheduler } from "./contexts/tracking/application/poll-scheduler.ts";
import { EnqueueOnContentChanged } from "./contexts/translation/application/enqueue-on-content-changed.ts";
import { TranslationWorker } from "./contexts/translation/application/translation-worker.ts";
import { DEFAULT_RETRY_POLICY } from "./contexts/translation/domain/retry-decision.ts";
import { cliConcurrency } from "./contexts/translation/infrastructure/cli-concurrency.ts";
import { SqliteTranslationJobRepository } from "./contexts/translation/infrastructure/sqlite-translation-job-repository.ts";
import { TrackingIssueContentReader } from "./contexts/translation/infrastructure/tracking-issue-content-reader.ts";
import { ScriptedTranslator } from "./test-harness/scripted-translator.ts";
import { IssueListQuery } from "./queries/issue-list.ts";
import { IssuePageQuery } from "./queries/issue-page.ts";
import type { TrackingRepository } from "./contexts/tracking/application/tracking-repository.port.ts";
import type { TranslationJobRepository } from "./contexts/translation/application/translation-job-repository.port.ts";
import type { UnitOfWork } from "./shared/ports/unit-of-work.port.ts";

/** Read model cho UI (ADR-0013); chỉ server HTTP dùng. */
export interface Queries {
  issuePage: IssuePageQuery;
  issueList: IssueListQuery;
}

function buildQueries(deps: { tracking: TrackingRepository; jobs: TranslationJobRepository; unitOfWork: UnitOfWork }): Queries {
  return { issuePage: new IssuePageQuery(deps), issueList: new IssueListQuery(deps) };
}

export interface Deps {
  translator: Translator;
  github: GitHubGateway;
  notifier: Notifier;
  clock: Clock;
  settings: SettingStore;
  /** Handle SQLite dùng chung; đóng khi tắt app. */
  storage: Database;
  /** Read model cho `/api/issues*` (008, ADR-0013). */
  queries: Queries;
  /** Chỉ có ở nhánh thật: người gọi (main.ts) `start()` sau khi server lên và `stop()` khi tắt. */
  scheduler?: PollScheduler;
  /** Chỉ có ở nhánh thật (006c): người gọi `recover()` → `start()` sau khi server lên, `stop()` khi tắt. Fake giữ worker trong `harness`. */
  translationWorker?: TranslationWorker;
  /** Chỉ có ở nhánh thật; test chạy trực tiếp một chu kỳ mà không chờ hẹn giờ. */
  pollCycle?: PollCycle;
  /** Chỉ có khi chạy fake — để mount test-harness routes. */
  harness?: {
    storage: Database;
    github: FakeGitHub;
    notifier: RecordingNotifier;
    clock: ControllableClock;
    pollCycle: PollCycle;
    /** Worker hàng đợi dịch (006): không tự chạy, test gọi `drain()`. */
    translationWorker: TranslationWorker;
    scriptedTranslator: ScriptedTranslator;
  };
}

/** Project cố định của chế độ fake (005b); chu kỳ chỉ chạy khi test gọi `POST /__test__/poll`. */
export const FAKE_POLL_PROJECT: PollProjectConfig = { owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [] };

/** Đầu vào nhánh thật: kết quả của `startup()` (storage đã mở, cấu hình đã kiểm) + chỗ tiêm cho test. */
export interface RealWiring {
  config: AppConfig;
  /** Đã mở bằng `openAppStorage(<dataDir>/app.db)`; `Deps.storage` giữ đúng handle này. */
  storage: Database;
  /** Mặc định `console.log`. */
  log?: (line: string) => void;
  /** Cấu hình `gh` (test trỏ tới fake-gh mức process). */
  gh?: Partial<GhCliConfig>;
  /** Hẹn giờ tiêm vào cho `PollScheduler` (test). */
  schedule?: (fn: () => void, delayMs: number) => () => void;
  /** Hẹn giờ tiêm vào cho `TranslationWorker` (test); riêng với `schedule` của poller. */
  translationSchedule?: (fn: () => void, delayMs: number) => () => void;
}

/** Ánh xạ cấu hình app sang tham số thuần của `PollCycle` (005b). */
function toPollProjectConfig(config: AppConfig): PollProjectConfig {
  const { owner, ownerType, number, statusField, closedStatuses } = config.project;
  return { owner, ownerType, number, statusField, closedStatuses: [...closedStatuses] };
}

/** Notifier không làm gì tới khi có toast thật (007). */
class NoopNotifier implements Notifier {
  async notify(): Promise<void> {}
}

/** Nơi DUY NHẤT quyết định adapter thật hay fake. Nhánh thật cần `real` (từ `startup()`). */
export function buildDeps(mode: string | undefined, real?: RealWiring): Deps {
  if (mode === "fake") {
    const github = new FakeGitHub();
    const notifier = new RecordingNotifier();
    const clock = new ControllableClock();
    // Fake dùng SQLite thật trong bộ nhớ (ADR-0008), không đụng tới dataDir.
    const storage = openAppStorage({ path: ":memory:" });
    const trackingRepository = new SqliteTrackingRepository(storage);
    const unitOfWork = new SqliteUnitOfWork(storage);
    const bus = new InProcessEventBus();
    const jobs = new SqliteTranslationJobRepository(storage);
    bus.subscribe("ContentChanged", new EnqueueOnContentChanged(jobs).handle);
    const pollCycle = new PollCycle({
      github,
      repository: trackingRepository,
      unitOfWork,
      publisher: bus,
      clock,
      project: FAKE_POLL_PROJECT,
      classifyStorageError: classifyStorageFailure,
    });
    const scriptedTranslator = new ScriptedTranslator(new FakeTranslator());
    const translator = new CachingTranslator({
      inner: scriptedTranslator,
      cache: new SqliteTranslationCache(storage, clock),
      engineVersion: () => ({ promptVersion: "fake/1", configuredModel: "" }),
    });
    // Worker không tự chạy và không recover tự động: e2e gọi `POST /__test__/translate` (drain) cho tất định.
    const translationWorker = new TranslationWorker({
      repository: jobs,
      reader: new TrackingIssueContentReader(trackingRepository),
      translator,
      unitOfWork,
      publisher: bus,
      clock,
      concurrency: () => 2,
      policy: DEFAULT_RETRY_POLICY,
      log: () => {},
      classifyStorageError: classifyStorageFailure,
    });
    return {
      translator,
      github,
      notifier,
      clock,
      settings: new SqliteSettingStore(storage),
      storage,
      queries: buildQueries({ tracking: trackingRepository, jobs, unitOfWork }),
      harness: { storage, github, notifier, clock, pollCycle, translationWorker, scriptedTranslator },
    };
  }
  if (!real) throw new Error("Nhánh adapter thật cần RealWiring (chạy startup() trước) hoặc APP_ADAPTERS=fake.");
  const { config, storage } = real;
  const clock = systemClock;
  const github = buildRealGitHubGateway(real.gh ?? {});
  const log = real.log ?? ((line: string) => console.log(line));
  const trackingRepository = new SqliteTrackingRepository(storage);
  const unitOfWork = new SqliteUnitOfWork(storage);
  const bus = new InProcessEventBus();
  const jobs = new SqliteTranslationJobRepository(storage);
  bus.subscribe("ContentChanged", new EnqueueOnContentChanged(jobs).handle);
  const pollCycle = new PollCycle({
    github,
    repository: trackingRepository,
    unitOfWork,
    publisher: bus,
    clock,
    project: toPollProjectConfig(config),
    classifyStorageError: classifyStorageFailure,
  });
  const translator = buildRealTranslator({ configPath: config.claudeCliConfig, storage, clock });
  const translationWorker = new TranslationWorker({
    repository: jobs,
    reader: new TrackingIssueContentReader(trackingRepository),
    translator,
    unitOfWork,
    publisher: bus,
    clock,
    concurrency: cliConcurrency(config.claudeCliConfig),
    policy: config.translationQueue,
    log,
    classifyStorageError: classifyStorageFailure,
    ...(real.translationSchedule ? { schedule: real.translationSchedule } : {}),
  });
  const scheduler = new PollScheduler({
    // Đánh thức worker sau mỗi chu kỳ (mọi transaction đã commit, kể cả FAIL/PARTIAL); handler của bus chỉ ghi DB (ADR-0011).
    runCycle: async () => {
      try {
        return await pollCycle.run();
      } finally {
        translationWorker.nudge();
      }
    },
    pollIntervalMin: config.pollIntervalMin,
    log,
    ...(real.schedule ? { schedule: real.schedule } : {}),
  });
  return {
    translator,
    github,
    notifier: new NoopNotifier(),
    clock,
    settings: new SqliteSettingStore(storage),
    storage,
    queries: buildQueries({ tracking: trackingRepository, jobs, unitOfWork }),
    scheduler,
    pollCycle,
    translationWorker,
  };
}

/** Adapter GitHub thật (`gh api graphql`, ADR-0010). Cùng một đường lắp cho `github-check` và nhánh thật của server. */
export function buildRealGitHubGateway(gh: Partial<GhCliConfig> = {}): GhCliGateway {
  return new GhCliGateway(gh);
}

export interface RealTranslatorOptions {
  /** File cấu hình Claude CLI (ADR-0003). Đọc lại mỗi lần dịch. */
  configPath: string;
  storage: Database;
  clock: Clock;
  observer?: CachingObserver;
  /** Bọc `Translator` bên trong cache (vd. đếm số lần gọi engine); không đổi hành vi nếu bỏ qua. */
  wrapInner?: (inner: Translator) => Translator;
}

/**
 * Translator thật: `CachingTranslator(ClaudeCliTranslator)` với cache SQLite (003, 003b).
 * Cùng một đường lắp cho `translate-issue` và nhánh adapter thật của server (005).
 */
export function buildRealTranslator(options: RealTranslatorOptions): Translator {
  const { configPath, storage, clock, observer, wrapInner } = options;
  const engine = new ClaudeCliTranslator(configPath);
  return new CachingTranslator({
    inner: wrapInner ? wrapInner(engine) : engine,
    cache: new SqliteTranslationCache(storage, clock),
    engineVersion: () => claudeCliEngineVersion(configPath),
    ...(observer ? { observer } : {}),
  });
}

export interface RealTranslationRuntimeOptions {
  /** Thư mục dữ liệu app (đã resolve); DB nằm ở `<dataDir>/app.db`. */
  dataDir: string;
  configPath: string;
  observer?: CachingObserver;
  wrapInner?: (inner: Translator) => Translator;
}

export interface RealTranslationRuntime {
  translator: Translator;
  /** Người gọi đóng khi xong. */
  storage: Database;
}

/**
 * Storage thật + translator thật cho CLI (`translate-issue`), cùng đồng hồ hệ thống.
 * Lỗi mở DB ném `StorageError`; lỗi sau khi đã mở thì DB được đóng trước khi ném lại.
 */
export function openRealTranslationRuntime(options: RealTranslationRuntimeOptions): RealTranslationRuntime {
  const { dataDir, ...rest } = options;
  const storage = openAppStorage({ path: path.join(dataDir, "app.db") });
  try {
    return { storage, translator: buildRealTranslator({ ...rest, storage, clock: systemClock }) };
  } catch (e) {
    storage.close();
    throw e;
  }
}
