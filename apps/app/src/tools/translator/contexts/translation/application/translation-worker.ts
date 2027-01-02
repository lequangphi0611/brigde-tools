import { TranslationFailure, type TranslationRequest } from "@app/core-translate";
import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import { noChangeSignals, type ChangeSignals } from "../../../../../shared/ports/change-signals.port.ts";
import { SIGNAL_JOB_CHANGED } from "../../../shared/change-topics.ts";
import type { DomainEventPublisher } from "../../../../../shared/ports/domain-event-publisher.port.ts";
import type { ErrorReporter } from "../../../../../shared/ports/error-reporter.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { classifyJobError, retryDecision, type RetryPolicy } from "../domain/retry-decision.ts";
import type { EngineRunRecord } from "../domain/engine-run-record.ts";
import type { ContentTranslation, JobErrorCode, JobItem, JobKeySource, TranslationJob } from "../domain/translation-job.ts";
import type { TranslationProviderId } from "../domain/translation-provider.ts";
import type { EngineRunRecordStore } from "./engine-run-record-store.port.ts";
import type { IssueContentReader } from "./issue-content-reader.port.ts";
import { translateErrorOf } from "./translate-errors.ts";
import { formatQueueStartLine, formatTranslateLine, type TranslateOutcome, type TranslationReport } from "./translate-line.ts";
import type { QueuePauseStore } from "./queue-pause-store.port.ts";
import type { TranslationJobRepository } from "./translation-job-repository.port.ts";
import type { TranslationEngineSelector } from "./translation-engine-selector.port.ts";

/**
 * Trạng thái của một lần chạy job mà `run` cần khi `process` ném (071: provider đã chọn, nếu có; 116: nguồn key, nếu có;
 * `keyMissing` = bộ chọn trả `keySource: null`, tức luật `requester` không cho key nào lúc chạy).
 */
interface RunState {
  provider?: TranslationProviderId;
  keySource?: JobKeySource;
  keyMissing?: boolean;
}

export interface TranslationWorkerDeps {
  readonly repository: TranslationJobRepository;
  readonly reader: IssueContentReader;
  /** (071, D-2) Chọn engine (đã bọc `CachingTranslator`, 003) cho mỗi lần chạy job, ngay trước `translate`. */
  readonly engines: TranslationEngineSelector;
  readonly unitOfWork: UnitOfWork;
  readonly publisher: DomainEventPublisher;
  readonly clock: Clock;
  /** Đọc mỗi lần bơm (cấu hình đổi không cần restart). */
  readonly concurrency: () => number;
  readonly policy: RetryPolicy;
  readonly log: (line: string) => void;
  /** Ghi lần gọi engine cuối (009); bỏ qua thì không ghi. Lỗi ghi bị nuốt. */
  readonly engineRuns?: EngineRunRecordStore;
  /** Phân loại lỗi lưu trữ: `undefined` = không phải lỗi lưu trữ. */
  readonly classifyStorageError: (e: unknown) => { sqliteCode?: number } | undefined;
  /** Tạm dừng hàng đợi (006b): bỏ qua thì không bao giờ tạm dừng. Đọc trước mỗi lần lấy job. */
  readonly pause?: QueuePauseStore;
  /** Đồng hồ đo thời gian chạy (ms); mặc định `performance.now`. */
  readonly elapsedClock?: () => number;
  /** Hẹn giờ cho vòng lặp `start()`; trả hàm huỷ. Mặc định `setTimeout` (unref). Riêng với `PollScheduler` để test điều khiển độc lập. */
  readonly schedule?: (fn: () => void, delayMs: number) => () => void;
  /** Báo cho UI khi job đổi trạng thái (052): nhận chạy, xong, lỗi, hẹn thử lại, huỷ, bỏ. Chỉ ghi nhận trong bộ nhớ. */
  readonly signals?: ChangeSignals;
  /** Báo job hỏng và lỗi của chính worker (221). */
  readonly errors?: ErrorReporter;
  /** Một job vừa tới lượt sau khi chờ chừng này (222). Chỉ ghi nhận trong bộ nhớ, không ném. */
  readonly onJobStarted?: (waitedMs: number) => void;
}

/** Phần đuôi dòng `[translate]` của một lần chạy: provider (071) + người yêu cầu, nguồn key (116, D-5). */
const runTail = (job: TranslationJob, state: RunState): { provider?: TranslationProviderId; requester: number | null; keySource?: JobKeySource } => ({
  ...(state.provider !== undefined ? { provider: state.provider } : {}),
  requester: job.requester?.userId ?? null,
  ...(state.keySource !== undefined ? { keySource: state.keySource } : {}),
});

/**
 * Job chỉ hỏng hẳn vì hai lý do này khi key là của người yêu cầu (`retryDecision`): key của app thì chờ, không hỏng. `key_unavailable` không có ở đây vì
 * nó cũng là lúc admin tắt key chung hay địa chỉ AI của app chưa đặt.
 */
const OWN_KEY_FAILURES: readonly JobErrorCode[] = ["key_rejected", "rate_limited"];

const MIN_ARM_MS = 1_000;
/** Nhịp an toàn và trần của timer: bù lần bơm bị lỡ (lỗi lưu trữ, đồng hồ nhảy, máy ngủ). */
const MAX_ARM_MS = 60_000;
/** Vòng lặp im lâu hơn thế này thì máy đã ngủ: lần bơm luôn cách nhau không quá `MAX_ARM_MS`. */
const ASLEEP_MS = 2 * MAX_ARM_MS;

const defaultSchedule: NonNullable<TranslationWorkerDeps["schedule"]> = (fn, delayMs) => {
  const handle = setTimeout(fn, delayMs);
  handle.unref();
  return () => clearTimeout(handle);
};

/** Worker của hàng đợi dịch (ADR-0012): lấy job, dịch, ghi kết quả, thử lại, khôi phục. */
export class TranslationWorker {
  private readonly inFlight = new Set<Promise<void>>();
  private tally = { ok: 0, retried: 0, failed: 0, skipped: 0 };
  private draining: Promise<TranslationReport> | null = null;
  /** Vòng lặp nền (`start()`/`stop()`); fake và `drain()` không dùng. */
  private looping = false;
  /** Sau `stop()` thì `pump()` không lấy job mới (kể cả `finally → pump()` của job đang chạy). */
  private stopped = false;
  /** AbortController của từng job đang dịch (006b): `abortJobs` sau commit của lệnh huỷ. */
  private readonly controllers = new Map<number, AbortController>();
  private cancelTimer: (() => void) | null = null;
  private nudgeHandle: NodeJS.Immediate | null = null;
  /** (222) Hàng đợi chạy liên tục từ lúc này (epoch ms): thời gian chờ không gồm lúc app tắt, máy ngủ hay hàng đợi bị tạm dừng. */
  private openSince = -Infinity;
  private lastPumpAt = -Infinity;

  constructor(private readonly deps: TranslationWorkerDeps) {
    // Delay 0 làm job lỗi được lấy lại ngay trong cùng `drain()` (vòng lặp vô hạn).
    const { maxAttempts, retryBaseDelaySec, retryMaxDelaySec } = deps.policy;
    for (const n of [maxAttempts, retryBaseDelaySec, retryMaxDelaySec]) {
      if (!Number.isInteger(n) || n < 1) throw new Error("RetryPolicy: maxAttempts, retryBaseDelaySec, retryMaxDelaySec phải là số nguyên ≥ 1");
    }
  }

  private signalJobChanged(): void {
    try {
      (this.deps.signals ?? noChangeSignals).signal(SIGNAL_JOB_CHANGED);
    } catch {
      // tín hiệu UI không bao giờ làm hỏng worker
    }
  }

  /** `concurrency()` ném lỗi hoặc trả giá trị không hợp lệ thì dùng 2 (như cấu hình Claude CLI không đọc được). */
  private slots(): number {
    try {
      const n = this.deps.concurrency();
      return Number.isInteger(n) && n >= 1 ? n : 2;
    } catch {
      return 2;
    }
  }

  /** Khôi phục job dở (chạy trước lần bơm đầu tiên) và in `[queue] START …`. Ném lỗi khi worker đang có job chạy. */
  recover(): void {
    if (this.inFlight.size > 0) throw new Error("recover() không được gọi khi đang có job chạy");
    const { repository, unitOfWork, clock, log } = this.deps;
    const recovered = unitOfWork.run(() => repository.recover(clock.now().toISOString(), this.deps.policy.maxAttempts));
    const counts = repository.counts();
    log(formatQueueStartLine({ recovered, queued: counts.queued, failed: counts.failed, paused: this.isPaused() }));
  }

  /** Hàng đợi đang tạm dừng? Lỗi đọc coi như đang tạm dừng (không lấy job khi không chắc). */
  private isPaused(): boolean {
    try {
      return this.deps.pause?.isPaused() ?? false;
    } catch (e) {
      this.logError(e);
      return true;
    }
  }

  /**
   * Abort lần dịch của các job đã bị yêu cầu huỷ (gọi SAU commit của `CancelIssueTranslation`). Job không do worker này
   * giữ thì bỏ qua. Kết quả (kể cả khi translator bỏ qua signal) không bao giờ được lưu: `process` đọc lại `cancelRequestedAt`.
   */
  abortJobs(jobIds: readonly number[]): void {
    for (const id of jobIds) this.controllers.get(id)?.abort();
  }

  /** Số job worker này đang chạy. */
  running(): number {
    return this.inFlight.size;
  }

  /** Bật vòng lặp: bơm ngay rồi hẹn timer. Gọi lần hai khi đang chạy: không làm gì. */
  start(): void {
    if (this.looping) return;
    this.looping = true;
    this.stopped = false;
    this.openSince = this.lastPumpAt = this.deps.clock.now().getTime();
    this.pump();
    this.arm();
  }

  /** Tắt vòng lặp, huỷ timer và `nudge` đang chờ. Job đang chạy để nguyên. Idempotent. */
  stop(): void {
    this.looping = false;
    this.stopped = true;
    this.cancelTimer?.();
    this.cancelTimer = null;
    if (this.nudgeHandle) clearImmediate(this.nudgeHandle);
    this.nudgeHandle = null;
  }

  /** Đánh thức worker (sau chu kỳ poll): hẹn một lần `pump()` + `arm()`; gộp nhiều lần gọi. Không làm gì khi chưa `start()` hoặc đã `stop()`. */
  nudge(): void {
    if (!this.looping || this.nudgeHandle) return;
    this.nudgeHandle = setImmediate(() => {
      this.nudgeHandle = null;
      if (!this.looping) return;
      this.pump();
      this.arm();
    });
  }

  /** Một timer `clamp(next_attempt_at sớm nhất − now, 1s, 60s)`; không có job hẹn giờ thì 60s. Mỗi lần thức tính lại theo giờ hệ thống. */
  private arm(): void {
    this.cancelTimer?.();
    this.cancelTimer = null;
    if (!this.looping) return;
    let delay = MAX_ARM_MS;
    try {
      const now = this.deps.clock.now();
      const earliest = this.deps.repository.earliestNextAttemptAt(now.toISOString());
      if (earliest !== undefined) delay = Math.min(MAX_ARM_MS, Math.max(MIN_ARM_MS, Date.parse(earliest) - now.getTime()));
    } catch (e) {
      this.logError(e);
    }
    if (!Number.isFinite(delay)) delay = MAX_ARM_MS;
    const schedule = this.deps.schedule ?? defaultSchedule;
    this.cancelTimer = schedule(() => {
      this.cancelTimer = null;
      if (!this.looping) return;
      this.pump();
      this.arm();
    }, delay);
  }

  /** (222) Lần bơm trước cách quá xa thì máy vừa ngủ dậy: thời gian chờ tính lại từ bây giờ. Gọi trước mọi lần tính thời gian chờ. */
  private trackSleep(): void {
    const now = this.deps.clock.now().getTime();
    if (this.looping && now - this.lastPumpAt > ASLEEP_MS) this.openSince = now;
    this.lastPumpAt = now;
  }

  private waitedMs(since: string, now: number): number {
    return Math.max(0, now - Math.max(Date.parse(since), this.openSince));
  }

  private reportWait(job: TranslationJob): void {
    try {
      this.deps.onJobStarted?.(this.waitedMs(job.waitingSince, Date.parse(job.startedAt ?? job.waitingSince)));
    } catch {
      // số đo không bao giờ làm hỏng worker
    }
  }

  /** (222) Job chạy được mà chưa tới lượt đã chờ lâu nhất bao lâu (ms); `null` khi không có, hoặc hàng đợi đang tạm dừng hay đã dừng. Không đổi hàng đợi. */
  longestWaitMs(): number | null {
    if (this.stopped || this.isPaused()) return null;
    this.trackSleep(); // máy ngủ dậy thì nhịp hỏi có thể tới trước lần bơm
    const now = this.deps.clock.now();
    const since = this.deps.repository.longestWaitingSince(now.toISOString());
    return since === undefined ? null : this.waitedMs(since, now.getTime());
  }

  /** (226, 227) Hàng đợi lúc này, cho trang Tốc độ và Cần xử lý. Không đổi hàng đợi. */
  queueNow(): { readonly paused: boolean; readonly waiting: number; readonly later: number; readonly failed: number; readonly failedOwnKey: number; readonly longestWaitMs: number | null } {
    const { repository, clock } = this.deps;
    const { ready, later } = repository.countQueued(clock.now().toISOString());
    const byReason = repository.failedCountsByReason();
    const failedOwnKey = OWN_KEY_FAILURES.reduce((n, reason) => n + (byReason[reason] ?? 0), 0);
    return { paused: this.isPaused(), waiting: ready, later, failed: repository.counts().failed, failedOwnKey, longestWaitMs: this.longestWaitMs() };
  }

  /** Lấp đầy slot rảnh bằng job chạy được ngay; không đợi job chạy xong. */
  pump(): void {
    if (this.stopped) return;
    const { repository, unitOfWork, clock } = this.deps;
    this.trackSleep();
    for (;;) {
      if (this.isPaused()) {
        this.openSince = clock.now().getTime();
        return;
      }
      if (this.inFlight.size >= this.slots()) return;
      let job: TranslationJob | undefined;
      try {
        job = unitOfWork.run(() => repository.claimNext(clock.now().toISOString()));
      } catch (e) {
        this.logError(e);
        return;
      }
      if (!job) return;
      this.reportWait(job);
      this.signalJobChanged(); // job vừa sang `running`
      const running = this.run(job).finally(() => {
        this.inFlight.delete(running);
        this.signalJobChanged(); // xong, lỗi, hẹn thử lại, huỷ hoặc bỏ
        this.pump();
        this.arm(); // job vừa hẹn thử lại có thể làm `next_attempt_at` sớm nhất đổi
      });
      this.inFlight.add(running);
    }
  }

  /**
   * Chờ tới khi không còn job đang chạy, không chủ động bơm job mới, rồi xoá số đếm của báo cáo `drain()`.
   * Chỉ harness `/__test__/reset` dùng, trước khi xoá bảng (027): job cũ không được nhận job của test sau, và không được tính vào báo cáo của nó.
   */
  async settle(): Promise<void> {
    while (this.inFlight.size > 0) await Promise.race([...this.inFlight]);
    this.tally = { ok: 0, retried: 0, failed: 0, skipped: 0 };
  }

  /** Bơm, chờ, lặp tới khi không còn job chạy được tại giờ hiện tại và không còn job đang chạy. */
  drain(): Promise<TranslationReport> {
    // Gọi chồng thì nhận lại kết quả của lần đang chạy (không reset tally giữa chừng).
    if (this.draining) return this.draining;
    const running = this.runDrain().finally(() => {
      this.draining = null;
    });
    this.draining = running;
    return running;
  }

  private async runDrain(): Promise<TranslationReport> {
    // Không reset tally ở đầu: job bắt đầu bằng `pump()` trước đó và đã xong trước lần drain này vẫn được tính (006b, AC-B11).
    this.pump();
    while (this.inFlight.size > 0) await Promise.race([...this.inFlight]);
    const counts = this.deps.repository.counts();
    const report = { ...this.tally, remaining: counts.queued + counts.running };
    this.tally = { ok: 0, retried: 0, failed: 0, skipped: 0 };
    return report;
  }

  private async run(job: TranslationJob): Promise<void> {
    const timer = this.deps.elapsedClock ?? (() => performance.now());
    const started = timer();
    const ms = () => Math.round(timer() - started);
    const state: RunState = {};
    let outcome: TranslateOutcome;
    try {
      outcome = await this.process(job, ms, state);
    } catch (e) {
      this.logError(e);
      // Lỗi ngoài lần dịch (đọc nội dung, chọn engine, lưu kết quả, event handler): không để job đứng `running` — đưa về như một lần thử lỗi `internal`.
      try {
        if (this.deps.repository.get(job.id)?.status !== "running") return;
        this.record(this.settleFailure(job, "internal", ms(), state));
      } catch (e2) {
        this.logError(e2); // chính lệnh này lỗi: job đứng running tới lần recover sau
      }
      return;
    }
    // Job đã xử lý xong: lỗi từ đây (vd. `log`) chỉ bị nuốt, không đổi DB.
    this.record(outcome);
  }

  private record(outcome: TranslateOutcome): void {
    if (outcome.kind === "ok") this.tally.ok++;
    else if (outcome.kind === "retry" || outcome.kind === "wait") this.tally.retried++;
    else if (outcome.kind === "fail") this.tally.failed++;
    else if (outcome.kind === "skip" || outcome.kind === "cancel") this.tally.skipped++;
    this.announce(outcome);
  }

  /**
   * Ghi `EngineRunRecord` kèm provider của engine đã chọn (072, D-5) và nguồn key của lần chạy (116, khi bộ chọn cho key); lỗi ghi không
   * bao giờ đổi kết quả job.
   */
  private recordEngineRun(outcome: EngineRunRecord["outcome"], provider: TranslationProviderId, keySource: JobKeySource | undefined): void {
    try {
      this.deps.engineRuns?.record({ at: this.deps.clock.now().toISOString(), outcome, provider, ...(keySource !== undefined ? { keySource } : {}) });
    } catch {
      // nuốt
    }
  }

  /** Dòng `[translate]` và báo lỗi (221). `log` ném lỗi không bao giờ làm worker dừng hay sinh unhandled rejection. */
  private announce(outcome: TranslateOutcome): void {
    const error = translateErrorOf(outcome);
    if (error !== null) this.deps.errors?.report(error);
    try {
      this.deps.log(formatTranslateLine(outcome));
    } catch {
      // nuốt
    }
  }

  /** Lỗi của chính worker (DB, event handler): không dừng vòng lặp; job có thể ở `running` tới lần khôi phục sau. */
  private logError(e: unknown): void {
    const storage = this.deps.classifyStorageError(e);
    this.announce(storage ? { kind: "storage", ...(storage.sqliteCode !== undefined ? { sqliteCode: storage.sqliteCode } : {}) } : { kind: "internal" });
  }

  /**
   * Quyết định thử lại / failed / chờ cho một lần lỗi, ghi trong UoW riêng. (116, D-6) Lỗi key: quyết định theo nguồn key của lần chạy,
   * không cộng lượt thử (`fail` ghi lại `attempts` trước lần chạy).
   */
  private settleFailure(job: TranslationJob, code: JobErrorCode, ms: number, state: RunState): TranslateOutcome {
    const { repository, unitOfWork, clock, policy } = this.deps;
    const decision = retryDecision(code, job.attempts, policy, clock.now(), state.keySource);
    const at = clock.now().toISOString();
    if (decision.action === "fail") {
      unitOfWork.run(() => repository.fail(job.id, decision.lastError, at, decision.attempts));
      return { kind: "fail", jobId: job.id, reason: code, attempt: job.attempts, maxAttempts: policy.maxAttempts, ms, ...runTail(job, state) };
    }
    unitOfWork.run(() =>
      repository.reschedule(job.id, { attempts: decision.attempts, nextAttemptAt: decision.nextAttemptAt, lastError: decision.lastError }, at),
    );
    if (decision.action === "wait") return { kind: "wait", jobId: job.id, reason: code, nextSec: decision.delaySec, ...runTail(job, state) };
    return { kind: "retry", jobId: job.id, reason: code, attempt: job.attempts, maxAttempts: policy.maxAttempts, nextSec: decision.delaySec, ms, ...runTail(job, state) };
  }

  private async process(job: TranslationJob, ms: () => number, state: RunState): Promise<TranslateOutcome> {
    const { repository, reader, engines, unitOfWork, publisher, clock } = this.deps;
    const now = () => clock.now().toISOString();

    // Đọc nội dung lúc chạy (text mới nhất), ngoài transaction.
    const view = reader.read(job.issueId, job.items.map((i) => i.contentId));
    // Issue đóng hoặc không theo dõi (006b): chỉ mục `requested` (người dùng bấm Dịch ngay, 011) được dịch; không còn mục nào thì bỏ job.
    const requestedIds = new Set(job.items.filter((i) => i.reason === "requested").map((i) => i.contentId));
    const onlyRequested = view !== undefined && (view.closed || !view.listening);
    if (onlyRequested && requestedIds.size === 0) {
      unitOfWork.run(() => repository.drop(job.id));
      return { kind: "skip", jobId: job.id, reason: view.closed ? "closed" : "unlistened", requester: job.requester?.userId ?? null };
    }
    const present = (view?.contents ?? []).filter((c) => !onlyRequested || requestedIds.has(c.contentId));
    if (present.length === 0) {
      unitOfWork.run(() => repository.drop(job.id));
      return { kind: "skip", jobId: job.id, reason: "missing", requester: job.requester?.userId ?? null };
    }
    // (231) Dịch bù bỏ qua nội dung đang có bản dịch đúng: bộ đệm cũ đã dọn thì dịch lại là trả tiền lần nữa cho cùng một chữ. Xét lúc chạy, không lúc xếp
    // việc: lần dịch trước của issue có thể vừa ghi một bản khác. Lý do khác thì vẫn dịch, vì người dùng được báo qua `TranslationReady`.
    const catchUp = job.items.filter((i) => i.reason === "catch_up").map((i) => i.contentId);
    const currentHash = new Map(repository.listTranslations(catchUp).map((t) => [t.contentId, t.sourceHash]));
    const contents = present.filter((c) => currentHash.get(c.contentId) !== c.hash);
    if (contents.length === 0) {
      unitOfWork.run(() => repository.drop(job.id));
      return { kind: "skip", jobId: job.id, reason: "translated", requester: job.requester?.userId ?? null };
    }
    const found = new Set(contents.map((c) => c.contentId));
    const items: JobItem[] = job.items.filter((i) => found.has(i.contentId));
    if (items.length !== job.items.length) unitOfWork.run(() => repository.keepItems(job.id, [...found]));

    const titleInJob = contents.some((c) => c.kind === "title");
    const request: TranslationRequest = {
      direction: { from: "ja", to: "vi" },
      segments: contents.map((c) => ({ id: c.contentId, text: c.text })),
      context: { glossary: [], ...(!titleInJob && view?.title ? { hint: view.title } : {}) },
    };
    const chars = contents.reduce((n, c) => n + c.text.length, 0);

    // (071, D-2) Chọn engine cho trọn lần chạy này, ngay trước khi dịch; đổi provider sau đó không chạm lần chạy đang dở.
    // (116, D-4) Theo người yêu cầu của job; nguồn key ghi lên job ngay (Hàng đợi thấy trong lúc chạy).
    const { provider, translator, keySource } = engines.select(job.requester);
    state.provider = provider;
    if (keySource !== null) {
      state.keySource = keySource;
      unitOfWork.run(() => repository.recordKeySource(job.id, keySource));
    } else {
      state.keyMissing = true;
    }

    const controller = new AbortController();
    this.controllers.set(job.id, controller);
    let result;
    let failure: { error: unknown } | undefined;
    try {
      result = await translator.translate(request, { signal: controller.signal });
      for (const c of contents) {
        if (!result.segments.some((s) => s.id === c.contentId)) throw new Error("Translator không trả đủ đoạn");
      }
    } catch (e) {
      failure = { error: e };
    } finally {
      this.controllers.delete(job.id);
    }

    // Job đang huỷ (006b, ADR-0020): bỏ kết quả hoặc lỗi, xoá job; không `content_translation`, không `TranslationReady`.
    // Đọc lại sau lần dịch, không có `await` giữa bước này và bước ghi bên dưới. Kết quả vẫn nằm trong cache của translator.
    const cancelled = unitOfWork.run(() => {
      if (repository.get(job.id)?.cancelRequestedAt == null) return false;
      repository.drop(job.id);
      return true;
    });
    if (cancelled) return { kind: "cancel", jobId: job.id, ms: ms(), provider, ...runTail(job, state) };

    if (failure || !result) {
      const e = failure?.error;
      // (116, D-6) Lỗi key tách khỏi lỗi dịch: phân loại từ `detail` (070) và từ việc luật `requester` không cho key nào lúc chạy.
      const code: JobErrorCode =
        e instanceof TranslationFailure
          ? classifyJobError({ reason: e.reason, detail: e.detail }, { requesterKeyMissing: state.keyMissing === true && job.requester?.keyRule === "requester" })
          : "internal";
      this.recordEngineRun(code, provider, state.keySource);
      return this.settleFailure(job, code, ms(), state);
    }

    const translatedAt = now();
    const byId = new Map(result.segments.map((s) => [s.id, s.text]));
    const translations: ContentTranslation[] = contents.map((c) => ({
      contentId: c.contentId,
      issueId: job.issueId,
      sourceHash: c.hash,
      text: byId.get(c.contentId)!,
      model: result.model,
      translatedAt,
    }));
    // Lưu kết quả, xoá job và phát event cùng một transaction.
    unitOfWork.run(() => {
      repository.complete(job.id, translations);
      publisher.publish([{ type: "TranslationReady", projectId: job.projectId, issueId: job.issueId, contents: items, occurredAt: translatedAt }]);
    });
    if (result.model !== null) this.recordEngineRun("ok", provider, state.keySource); // trúng cache hết (engine=skipped) thì không gọi engine
    return { kind: "ok", jobId: job.id, segments: contents.length, chars, engine: result.model !== null ? "called" : "skipped", attempt: job.attempts, ms: ms(), ...(result.outputTokens !== undefined ? { outTokens: result.outputTokens } : {}), provider, ...runTail(job, state) };
  }
}
