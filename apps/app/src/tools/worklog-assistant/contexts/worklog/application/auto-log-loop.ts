import type { ErrorReporter } from "../../../../../shared/ports/error-reporter.port.ts";
import type { RunAutoLog } from "./run-auto-log.ts";

/** Nhịp hỏi "có ngày nào tới giờ chưa" (206). Chỉ đọc DB khi chưa tới giờ. */
export const AUTO_LOG_TICK_MS = 30_000;

export interface AutoLogLoopDeps {
  readonly run: Pick<RunAutoLog, "round">;
  readonly log: (line: string) => void;
  /** Báo cả vòng hỏng (221). */
  readonly errors?: ErrorReporter;
  /** Hẹn giờ tiêm vào; trả hàm huỷ. Mặc định `setTimeout` (unref). */
  readonly schedule?: (fn: () => void, delayMs: number) => () => void;
}

const defaultSchedule: NonNullable<AutoLogLoopDeps["schedule"]> = (fn, delayMs) => {
  const handle = setTimeout(fn, delayMs);
  handle.unref();
  return () => clearTimeout(handle);
};

/**
 * Bộ hẹn giờ của tự log (206), chỉ nhánh thật: chạy một vòng ngay khi app lên, rồi mỗi 30 giây kể từ lúc vòng trước xong. Vòng ném lỗi thì in mã và
 * chạy tiếp. `stop` không đợi lần ghi đang chạy: ý định ghi đã lưu, nên lần sau app lên dòng đó thành chưa rõ (ADR-0077 mục 5).
 */
export class AutoLogLoop {
  private cancelTimer: (() => void) | null = null;
  private stopped = true;

  constructor(private readonly deps: AutoLogLoopDeps) {}

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    void this.tick();
  }

  stop(): void {
    this.stopped = true;
    this.cancelTimer?.();
    this.cancelTimer = null;
  }

  private async tick(): Promise<void> {
    try {
      await this.deps.run.round();
    } catch {
      if (!this.stopped) this.failed();
    }
    if (this.stopped) return;
    this.cancelTimer = (this.deps.schedule ?? defaultSchedule)(() => void this.tick(), AUTO_LOG_TICK_MS);
  }

  private failed(): void {
    try {
      this.deps.errors?.report({ kind: "system", tool: "worklog-assistant", code: "auto_log_failed", source: "auto-log", userId: null });
      this.deps.log("[worklog] AUTO_LOG_FAIL internal");
    } catch {
      // log lỗi không được làm dừng vòng lặp
    }
  }
}
