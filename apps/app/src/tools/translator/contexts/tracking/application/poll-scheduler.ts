import type { PollRoundReport } from "./poll-report.ts";
import { formatPollIdleLine, formatPollLine } from "./poll-line.ts";

export interface PollSchedulerDeps {
  /** Chạy một vòng poll (thường `() => pollRecorder.run()`); ném lỗi cũng được. */
  readonly runRound: () => Promise<PollRoundReport>;
  readonly pollIntervalMin: number;
  readonly log: (line: string) => void;
  /**
   * Có project đang theo dõi không (013b; thường `() => configuredProjects.list().length > 0`). Không có → scheduler nằm im
   * tới khi `wake()`. Bỏ qua = luôn có project.
   */
  readonly hasProjects?: () => boolean;
  /** Hẹn giờ tiêm vào; trả hàm huỷ. Mặc định `setTimeout` (unref). */
  readonly schedule?: (fn: () => void, delayMs: number) => () => void;
}

const defaultSchedule: NonNullable<PollSchedulerDeps["schedule"]> = (fn, delayMs) => {
  const handle = setTimeout(fn, delayMs);
  handle.unref();
  return () => clearTimeout(handle);
};

/**
 * Vòng lặp poll: chạy ngay khi `start()` (không có project: in `[poll] IDLE no_project` một lần rồi nằm im, 013b), rồi hẹn vòng sau `pollIntervalMin` phút kể từ lúc vòng trước xong (013a: mỗi vòng
 * quét tuần tự mọi project, mỗi project một dòng `[poll] … project=<seq>`). Không bao giờ hai vòng cùng lúc; vòng ném lỗi
 * được bắt và in `[poll] FAIL internal`. `wake()` (013b): có project mới → chạy vòng ngay (huỷ hẹn giờ; đang chạy thì
 * gộp mọi `wake()` thành đúng một vòng nữa ngay sau vòng hiện tại).
 */
export class PollScheduler {
  private cancelTimer: (() => void) | null = null;
  private running = false;
  private stopped = true;
  private rerun = false;
  private announcedIdle = false;

  constructor(private readonly deps: PollSchedulerDeps) {}

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    const has = this.checkProjects();
    if (has === "no") {
      this.announceIdle();
      return;
    }
    if (has === "error") {
      this.failProjectsCheck();
      return;
    }
    void this.tick();
  }

  /** Đánh thức poller (013b): chạy vòng ngay, hoặc đúng một vòng nữa ngay sau vòng đang chạy. Đã `stop()` thì không làm gì. */
  wake(): void {
    if (this.stopped) return;
    if (this.running) {
      this.rerun = true;
      return;
    }
    this.cancelTimer?.();
    this.cancelTimer = null;
    void this.tick();
  }

  stop(): void {
    this.stopped = true;
    this.rerun = false;
    this.cancelTimer?.();
    this.cancelTimer = null;
  }

  /**
   * `hasProjects()` đọc DB nên có thể ném (lỗi SQLite). Ném ở đây không được thành unhandled rejection làm chết process
   * (tick chạy từ hẹn giờ và `wake()`): coi là lỗi nội bộ, in `[poll] FAIL internal`, hẹn vòng sau (không gọi `runRound`:
   * không biết có project hay không thì không ghi `PollRecord`).
   */
  private checkProjects(): "yes" | "no" | "error" {
    if (!this.deps.hasProjects) return "yes";
    try {
      return this.deps.hasProjects() ? "yes" : "no";
    } catch {
      return "error";
    }
  }

  private failProjectsCheck(): void {
    try {
      this.deps.log(formatPollLine({ status: "FAIL", cause: { type: "internal" } }));
    } catch {
      // log lỗi không được làm dừng vòng lặp
    }
    this.scheduleNext();
  }

  private scheduleNext(): void {
    if (this.stopped) return;
    const schedule = this.deps.schedule ?? defaultSchedule;
    this.cancelTimer = schedule(() => void this.tick(), this.deps.pollIntervalMin * 60_000);
  }

  private announceIdle(): void {
    if (this.announcedIdle) return;
    this.announcedIdle = true;
    try {
      this.deps.log(formatPollIdleLine());
    } catch {
      // log lỗi không được làm hỏng khởi động
    }
  }

  private async tick(): Promise<void> {
    if (this.running || this.stopped) return;
    this.cancelTimer = null;
    // Không còn project: về nằm im, không vòng, không PollRecord, không dòng log thêm.
    const has = this.checkProjects();
    if (has === "no") return;
    if (has === "error") {
      this.failProjectsCheck();
      return;
    }
    this.running = true;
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
    if (this.rerun) {
      this.rerun = false;
      void this.tick();
      return;
    }
    this.scheduleNext();
  }
}
