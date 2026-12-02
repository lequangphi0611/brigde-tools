import type { PollRoundReport } from "./poll-report.ts";
import { formatPollLine } from "./poll-line.ts";

export interface PollSchedulerDeps {
  /** Chạy một vòng poll (thường `() => pollRecorder.run()`); ném lỗi cũng được. */
  readonly runRound: () => Promise<PollRoundReport>;
  readonly pollIntervalMin: number;
  readonly log: (line: string) => void;
  /** Hẹn giờ tiêm vào; trả hàm huỷ. Mặc định `setTimeout` (unref). */
  readonly schedule?: (fn: () => void, delayMs: number) => () => void;
}

const defaultSchedule: NonNullable<PollSchedulerDeps["schedule"]> = (fn, delayMs) => {
  const handle = setTimeout(fn, delayMs);
  handle.unref();
  return () => clearTimeout(handle);
};

/**
 * Vòng lặp poll: chạy ngay khi `start()`, rồi hẹn vòng sau `pollIntervalMin` phút kể từ lúc vòng trước xong (013a: mỗi vòng
 * quét tuần tự mọi project, mỗi project một dòng `[poll] … project=<seq>`). Không bao giờ hai vòng cùng lúc; vòng ném lỗi
 * được bắt và in `[poll] FAIL internal`.
 */
export class PollScheduler {
  private cancelTimer: (() => void) | null = null;
  private running = false;
  private stopped = true;

  constructor(private readonly deps: PollSchedulerDeps) {}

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
    if (this.running || this.stopped) return;
    this.running = true;
    this.cancelTimer = null;
    let lines: string[];
    try {
      lines = (await this.deps.runRound()).projects.map((p) => formatPollLine(p.report, p.seq));
    } catch {
      // Cả vòng ném lỗi lạ (`PollRound` đã bắt lỗi từng project, nên chỉ lỗi ngoài chu kỳ mới tới đây): dòng không có `project=<seq>`
      // vì không biết project nào. `PollRecorder` đã ghi FAIL `internal` cho bản ghi gộp.
      lines = [formatPollLine({ status: "FAIL", cause: { type: "internal" } })];
    }
    for (const line of lines) {
      try {
        this.deps.log(line);
      } catch {
        // log lỗi không được làm dừng vòng lặp
      }
    }
    this.running = false;
    if (this.stopped) return;
    const schedule = this.deps.schedule ?? defaultSchedule;
    this.cancelTimer = schedule(() => void this.tick(), this.deps.pollIntervalMin * 60_000);
  }
}
