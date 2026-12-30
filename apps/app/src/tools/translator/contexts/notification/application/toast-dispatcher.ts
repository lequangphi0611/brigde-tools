import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { ErrorReporter } from "../../../../../shared/ports/error-reporter.port.ts";
import { ToastFailure, type Notifier } from "../../../shared/ports/notifier.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { buildIssueToast } from "../domain/build-issue-toast.ts";
import type { ToastErrorCode } from "../domain/toast-kind.ts";
import type { ToastContentReader } from "./toast-content-reader.port.ts";
import { formatToastFailLine, formatToastOkLine, formatToastStartLine, formatToastStorageLine } from "./toast-line.ts";
import type { ToastRepository } from "./toast-repository.port.ts";

export interface ToastDispatcherDeps {
  readonly repository: ToastRepository;
  readonly reader: ToastContentReader;
  readonly notifier: Notifier;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  /** `http://localhost:<port>`. */
  readonly baseUrl: string;
  readonly log: (line: string) => void;
  /** Phân loại lỗi lưu trữ (lắp ở composition root): `undefined` = không phải lỗi lưu trữ. */
  readonly classifyStorageError: (e: unknown) => { sqliteCode?: number } | undefined;
  /** Báo toast hỏng (221). */
  readonly errors?: ErrorReporter;
  /** Đồng hồ đo thời gian gửi (ms); mặc định `performance.now`. */
  readonly elapsedClock?: () => number;
  /** Thời gian tối đa `stop()` chờ lần gửi đang chạy (mặc định bằng timeout gửi, 15 giây). */
  readonly stopTimeoutMs?: number;
}

export const DEFAULT_STOP_TIMEOUT_MS = 15000;

/**
 * Bộ gửi toast (ADR-0016): đọc hàng `pending` ngoài transaction, gửi tuần tự, tối đa một lần mỗi hàng
 * (`sending` trước khi gọi notifier; còn `sending` lúc khởi động thì `failed interrupted`). Mọi lỗi bị bắt:
 * không ảnh hưởng worker dịch, không unhandled rejection.
 */
export class ToastDispatcher {
  private looping = false;
  private nudgeHandle: NodeJS.Immediate | null = null;
  /** Xâu mọi lượt chạy: không bao giờ hai lần gửi song song. */
  private tail: Promise<unknown> = Promise.resolve();

  constructor(private readonly deps: ToastDispatcherDeps) {}

  /** Đánh dấu hàng `sending` dở là lỗi, in `[toast] START …`, bắt đầu gửi `pending`. Gọi lần hai: không làm gì. */
  start(): void {
    if (this.looping) return;
    this.looping = true;
    const { repository, clock, log } = this.deps;
    try {
      const interrupted = repository.failInterrupted(clock.now().toISOString());
      log(formatToastStartLine({ pending: repository.countPending(), interrupted }));
    } catch (e) {
      this.logStorage(e);
    }
    this.nudge();
  }

  /** Hẹn một lần gửi qua `setImmediate` (gộp nhiều lần gọi; chạy sau khi transaction hiện tại kết thúc). Không làm gì trước `start()` hoặc sau `stop()`. */
  nudge(): void {
    if (!this.looping || this.nudgeHandle) return;
    this.nudgeHandle = setImmediate(() => {
      this.nudgeHandle = null;
      if (!this.looping) return;
      void this.serial(() => this.loop(() => this.looping));
    });
  }

  /** Fake/test: gửi tới khi hết `pending` (không cần `start()`). Trả số hàng đã xử lý. */
  drain(): Promise<number> {
    return this.serial(() => this.loop(() => true));
  }

  /**
   * Không lấy hàng mới; lần gửi đang chạy không bị huỷ nhưng `stop()` chờ nó xong (tối đa `stopTimeoutMs`) để người
   * gọi đóng DB sau đó. Idempotent.
   */
  async stop(): Promise<void> {
    this.looping = false;
    if (this.nudgeHandle) clearImmediate(this.nudgeHandle);
    this.nudgeHandle = null;
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, this.deps.stopTimeoutMs ?? DEFAULT_STOP_TIMEOUT_MS);
    });
    try {
      await Promise.race([this.tail, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.tail.then(fn);
    this.tail = run.catch(() => undefined);
    return run;
  }

  private async loop(keepGoing: () => boolean): Promise<number> {
    let handled = 0;
    while (keepGoing()) {
      if (!(await this.dispatchOne())) break;
      handled++;
    }
    return handled;
  }

  /** Xử lý một hàng `pending`; `false` khi hết hàng hoặc lỗi lưu trữ lúc lấy hàng (tránh vòng lặp nóng). */
  private async dispatchOne(): Promise<boolean> {
    const { repository, reader, notifier, unitOfWork, clock, baseUrl, log } = this.deps;
    const now = () => clock.now().toISOString();
    let record;
    try {
      record = unitOfWork.run(() => repository.claimNextPending(now()));
    } catch (e) {
      this.logStorage(e);
      return false;
    }
    if (!record) return false;

    const timer = this.deps.elapsedClock ?? (() => performance.now());
    const started = timer();
    let failure: { reason: ToastErrorCode; exitCode?: number } | null = null;
    try {
      const content = reader.read(record.projectId, record.issueId);
      if (!content || content.titleVi === null || content.titleVi.trim() === "") failure = { reason: "content_missing" };
      else {
        await notifier.notify(
          buildIssueToast({ issueId: record.issueId, titleVi: content.titleVi, projectTitle: content.projectTitle, baseUrl }),
        );
      }
    } catch (e) {
      failure = e instanceof ToastFailure ? { reason: e.reason, ...(e.exitCode !== undefined ? { exitCode: e.exitCode } : {}) } : { reason: "internal" };
    }
    const ms = timer() - started;
    try {
      if (failure) repository.markFailed(record.id, failure.reason, now());
      else repository.markSent(record.id, now());
    } catch (e) {
      this.logStorage(e);
      return true;
    }
    if (failure) this.reportFailure(failure.reason);
    log(failure ? formatToastFailLine({ kind: record.kind, ...failure }) : formatToastOkLine({ kind: record.kind, ms }));
    return true;
  }

  private reportFailure(detail: string): void {
    this.deps.errors?.report({ kind: "system", tool: "translator", code: "toast_failed", detail, source: "toast", userId: null });
  }

  private logStorage(e: unknown): void {
    this.reportFailure("storage");
    try {
      const info = this.deps.classifyStorageError(e);
      this.deps.log(formatToastStorageLine(info?.sqliteCode !== undefined ? { sqliteCode: info.sqliteCode } : {}));
    } catch {
      // log không được làm hỏng bộ gửi
    }
  }
}
