import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { vnDateOf, type VnDate } from "../../../shared/vn-date.ts";
import { ERROR_MERGE_MS, errorKeyOf, MAX_ERROR_EVENTS_PER_DAY, oldestKeptErrorDay, oldestKeptEventDay, type AppError, type ErrorEvent } from "../domain/app-error.ts";
import type { ErrorLogRepository } from "./error-log-repository.port.ts";
import { errorsDroppedLine, errorsFailedLine } from "./errors-line.ts";

/** Chờ trước lần ghi, rồi trước mỗi lần thử lại. Ghi SQLite chặn cả app tới 5 giây khi DB bị khoá, nên thử lại phải thưa dần. */
export const ERROR_WRITE_DELAYS_MS = [1_000, 5_000, 30_000, 60_000] as const;
/** Số dòng tối đa chờ ghi trong RAM. */
export const MAX_PENDING_ERRORS = 500;

export interface RecordErrorsDeps {
  readonly errors: ErrorLogRepository;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly log: (line: string) => void;
  /** Mã SQLite của lỗi, nếu là lỗi lưu trữ. */
  readonly sqliteCodeOf: (e: unknown) => number | undefined;
  /** Hẹn giờ; trả hàm huỷ. Mặc định `setTimeout` (unref). */
  readonly schedule?: (fn: () => void, delayMs: number) => () => void;
}

const defaultSchedule: NonNullable<RecordErrorsDeps["schedule"]> = (fn, delayMs) => {
  const handle = setTimeout(fn, delayMs);
  handle.unref();
  return () => clearTimeout(handle);
};

/**
 * Ghi lỗi của app (221, ADR-0086): `record` chỉ gom vào RAM (gộp lần lặp), một giây sau mới ghi cả nhóm trong một transaction. Nhờ vậy gọi được
 * trong transaction của việc khác và request không chờ ghi. **Không bao giờ ném.** Ghi hỏng thì giữ lại và thử lại thưa dần; một chuỗi lần hỏng
 * chỉ in một dòng log. Không có lỗi nào chờ thì không có hẹn giờ nào.
 */
export class RecordErrors {
  private pending: ErrorEvent[] = [];
  /** Vị trí trong `pending` của dòng gần nhất theo khoá lỗi. */
  private readonly latest = new Map<string, number>();
  private cancelTimer: (() => void) | null = null;
  private prunedOn: VnDate | null = null;
  private failures = 0;
  private dropped = 0;
  private stopped = false;

  constructor(private readonly deps: RecordErrorsDeps) {}

  record(error: AppError): void {
    if (this.stopped) return;
    try {
      const now = this.deps.clock.now();
      const at = now.toISOString();
      const day = vnDateOf(now);
      const key = errorKeyOf(error);
      const index = this.latest.get(key);
      const open = index === undefined ? undefined : this.pending[index];
      if (index !== undefined && open !== undefined && open.day === day && open.lastAt >= mergeSince(at)) {
        this.pending[index] = { ...open, lastAt: at > open.lastAt ? at : open.lastAt, count: open.count + 1 };
      } else if (this.pending.length < MAX_PENDING_ERRORS) {
        this.latest.set(key, this.pending.length);
        this.pending.push({ ...error, day, firstAt: at, lastAt: at, count: 1 });
      } else this.dropped++;
      this.arm();
    } catch {
      // ghi nhận lỗi không được làm hỏng việc đang chạy
    }
  }

  /** Ghi ngay mọi lỗi đang chờ. Hỏng thì giữ lại và hẹn thử lại. Chỉ gọi khi không ở trong transaction nào. */
  flush(): void {
    this.cancelTimer?.();
    this.cancelTimer = null;
    if (this.pending.length === 0) return;
    const { unitOfWork, clock, sqliteCodeOf } = this.deps;
    try {
      const today = vnDateOf(clock.now());
      unitOfWork.run(() => {
        if (this.prunedOn !== today) this.deps.errors.deleteBefore(oldestKeptEventDay(today), oldestKeptErrorDay(today));
        for (const event of this.pending) this.write(event);
      });
      this.prunedOn = today;
      this.pending = [];
      this.latest.clear();
      this.failures = 0;
      if (this.dropped > 0) this.safeLog(errorsDroppedLine(this.dropped));
      this.dropped = 0;
    } catch (e) {
      if (this.failures === 0) this.safeLog(errorsFailedLine(sqliteCodeOf(e)));
      this.failures++;
      this.arm();
    }
  }

  /** App đang tắt: ghi nốt rồi thôi nhận. Gọi trước khi đóng DB. */
  stop(): void {
    this.stopped = true;
    this.flush();
    this.cancelTimer?.();
    this.cancelTimer = null;
  }

  /** Bỏ mọi lỗi đang chờ và lần dọn gần nhất, như khi app vừa chạy lại (harness `/reset`). */
  restart(): void {
    this.cancelTimer?.();
    this.cancelTimer = null;
    this.pending = [];
    this.latest.clear();
    this.prunedOn = null;
    this.failures = 0;
    this.dropped = 0;
  }

  private write(event: ErrorEvent): void {
    const { errors } = this.deps;
    errors.addCount(event.day, event, event.count);
    if (errors.extendEvent(event, mergeSince(event.firstAt))) return;
    if (errors.countEvents(event.day, event.userId) < MAX_ERROR_EVENTS_PER_DAY) errors.addEvent(event);
  }

  private arm(): void {
    if (this.cancelTimer !== null || this.stopped) return;
    const delay = ERROR_WRITE_DELAYS_MS[Math.min(this.failures, ERROR_WRITE_DELAYS_MS.length - 1)]!;
    this.cancelTimer = (this.deps.schedule ?? defaultSchedule)(() => this.flush(), delay);
  }

  private safeLog(line: string): void {
    try {
      this.deps.log(line);
    } catch {
      // log lỗi không được làm hỏng việc ghi
    }
  }
}

const mergeSince = (at: string): string => new Date(Date.parse(at) - ERROR_MERGE_MS).toISOString();
