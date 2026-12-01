import { TranslationFailure, type TranslationRequest, type Translator } from "@app/core-translate";
import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { DomainEventPublisher } from "../../../shared/ports/domain-event-publisher.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { retryDecision, type RetryPolicy } from "../domain/retry-decision.ts";
import type { ContentTranslation, JobErrorCode, JobItem, TranslationJob } from "../domain/translation-job.ts";
import type { IssueContentReader } from "./issue-content-reader.port.ts";
import { formatQueueStartLine, formatTranslateLine, type TranslateOutcome, type TranslationReport } from "./translate-line.ts";
import type { TranslationJobRepository } from "./translation-job-repository.port.ts";

export interface TranslationWorkerDeps {
  readonly repository: TranslationJobRepository;
  readonly reader: IssueContentReader;
  /** Đã bọc `CachingTranslator` (003). */
  readonly translator: Translator;
  readonly unitOfWork: UnitOfWork;
  readonly publisher: DomainEventPublisher;
  readonly clock: Clock;
  /** Đọc mỗi lần bơm (cấu hình đổi không cần restart). */
  readonly concurrency: () => number;
  readonly policy: RetryPolicy;
  readonly log: (line: string) => void;
  /** Phân loại lỗi lưu trữ: `undefined` = không phải lỗi lưu trữ. */
  readonly classifyStorageError: (e: unknown) => { sqliteCode?: number } | undefined;
  /** Đồng hồ đo thời gian chạy (ms); mặc định `performance.now`. */
  readonly elapsedClock?: () => number;
}

/** Worker của hàng đợi dịch (ADR-0012): lấy job, dịch, ghi kết quả, thử lại, khôi phục. */
export class TranslationWorker {
  private readonly inFlight = new Set<Promise<void>>();
  private tally = { ok: 0, retried: 0, failed: 0, skipped: 0 };

  constructor(private readonly deps: TranslationWorkerDeps) {}

  /** Khôi phục job dở (chạy trước lần bơm đầu tiên) và in `[queue] START …`. */
  recover(): void {
    const { repository, unitOfWork, clock, log } = this.deps;
    const recovered = unitOfWork.run(() => repository.recover(clock.now().toISOString()));
    const counts = repository.counts();
    log(formatQueueStartLine({ recovered, queued: counts.queued, failed: counts.failed }));
  }

  /** Lấp đầy slot rảnh bằng job chạy được ngay; không đợi job chạy xong. */
  pump(): void {
    const { repository, unitOfWork, clock } = this.deps;
    for (;;) {
      if (this.inFlight.size >= Math.max(1, this.deps.concurrency())) return;
      let job: TranslationJob | undefined;
      try {
        job = unitOfWork.run(() => repository.claimNext(clock.now().toISOString()));
      } catch (e) {
        this.logError(e);
        return;
      }
      if (!job) return;
      const running = this.run(job).finally(() => {
        this.inFlight.delete(running);
        this.pump();
      });
      this.inFlight.add(running);
    }
  }

  /** Bơm, chờ, lặp tới khi không còn job chạy được tại giờ hiện tại và không còn job đang chạy. */
  async drain(): Promise<TranslationReport> {
    this.tally = { ok: 0, retried: 0, failed: 0, skipped: 0 };
    this.pump();
    while (this.inFlight.size > 0) await Promise.race([...this.inFlight]);
    const counts = this.deps.repository.counts();
    return { ...this.tally, remaining: counts.queued + counts.running };
  }

  private async run(job: TranslationJob): Promise<void> {
    const timer = this.deps.elapsedClock ?? (() => performance.now());
    const started = timer();
    const ms = () => Math.round(timer() - started);
    try {
      const outcome = await this.process(job, ms);
      this.record(outcome);
    } catch (e) {
      this.logError(e);
    }
  }

  private record(outcome: TranslateOutcome): void {
    this.deps.log(formatTranslateLine(outcome));
    if (outcome.kind === "ok") this.tally.ok++;
    else if (outcome.kind === "retry" || outcome.kind === "wait") this.tally.retried++;
    else if (outcome.kind === "fail") this.tally.failed++;
    else if (outcome.kind === "skip") this.tally.skipped++;
  }

  /** Lỗi của chính worker (DB, event handler): không dừng vòng lặp; job có thể ở `running` tới lần khôi phục sau. */
  private logError(e: unknown): void {
    const storage = this.deps.classifyStorageError(e);
    this.deps.log(
      formatTranslateLine(storage ? { kind: "storage", ...(storage.sqliteCode !== undefined ? { sqliteCode: storage.sqliteCode } : {}) } : { kind: "internal" }),
    );
  }

  private async process(job: TranslationJob, ms: () => number): Promise<TranslateOutcome> {
    const { repository, reader, translator, unitOfWork, publisher, clock, policy } = this.deps;
    const now = () => clock.now().toISOString();

    // Đọc nội dung lúc chạy (text mới nhất), ngoài transaction.
    const view = reader.read(job.issueId, job.items.map((i) => i.contentId));
    if (view?.closed) {
      unitOfWork.run(() => repository.drop(job.id));
      return { kind: "skip", jobId: job.id, reason: "closed" };
    }
    const contents = view?.contents ?? [];
    if (contents.length === 0) {
      unitOfWork.run(() => repository.drop(job.id));
      return { kind: "skip", jobId: job.id, reason: "missing" };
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

    let result;
    try {
      result = await translator.translate(request);
      for (const c of contents) {
        if (!result.segments.some((s) => s.id === c.contentId)) throw new Error("Translator không trả đủ đoạn");
      }
    } catch (e) {
      const code: JobErrorCode = e instanceof TranslationFailure ? e.reason : "internal";
      const decision = retryDecision(code, job.attempts, policy, clock.now());
      if (decision.action === "fail") {
        unitOfWork.run(() => repository.fail(job.id, decision.lastError, now()));
        return { kind: "fail", jobId: job.id, reason: code, attempt: job.attempts, maxAttempts: policy.maxAttempts, ms: ms() };
      }
      unitOfWork.run(() =>
        repository.reschedule(job.id, { attempts: decision.attempts, nextAttemptAt: decision.nextAttemptAt, lastError: decision.lastError }, now()),
      );
      if (decision.action === "wait") return { kind: "wait", jobId: job.id, reason: code, nextSec: decision.delaySec };
      return { kind: "retry", jobId: job.id, reason: code, attempt: job.attempts, maxAttempts: policy.maxAttempts, nextSec: decision.delaySec, ms: ms() };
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
    return { kind: "ok", jobId: job.id, segments: contents.length, chars, engine: result.model !== null ? "called" : "skipped", attempt: job.attempts, ms: ms() };
  }
}
