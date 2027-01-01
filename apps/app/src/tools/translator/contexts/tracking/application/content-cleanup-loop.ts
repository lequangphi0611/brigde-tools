import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { ErrorReporter } from "../../../../../shared/ports/error-reporter.port.ts";
import { vnDateOf } from "../../../../../shared/vn-date.ts";
import type { CleanIssueContents } from "./clean-issue-contents.ts";
import { formatCleanupLine } from "./content-cleanup-line.ts";
import type { ContentCleanupStore } from "./content-cleanup-store.port.ts";

/** Lần hỏi đầu sau khi app lên: đủ để poller quét xong vòng đầu. */
export const CLEANUP_FIRST_CHECK_MS = 10 * 60_000;
export const CLEANUP_CHECK_MS = 60 * 60_000;

export interface ContentCleanupLoopDeps {
  readonly cleanup: Pick<CleanIssueContents, "run" | "stop" | "isRunning">;
  readonly store: Pick<ContentCleanupStore, "rule" | "lastRun">;
  readonly clock: Clock;
  readonly log: (line: string) => void;
  readonly errors?: ErrorReporter;
  /** Hẹn giờ tiêm vào; trả hàm huỷ. Mặc định `setTimeout` (unref). */
  readonly schedule?: (fn: () => void, delayMs: number) => () => void;
}

const defaultSchedule: NonNullable<ContentCleanupLoopDeps["schedule"]> = (fn, delayMs) => {
  const handle = setTimeout(fn, delayMs);
  handle.unref();
  return () => clearTimeout(handle);
};

/**
 * Bộ hẹn giờ của việc dọn nội dung (230), chỉ nhánh thật: mỗi giờ hỏi một lần, và mỗi ngày giờ VN dọn một lượt khi luật đang bật. Lượt không hỏi được GitHub
 * thì giờ sau làm lại. Không bao giờ ném.
 */
export class ContentCleanupLoop {
  private cancelTimer: (() => void) | null = null;
  private stopped = true;

  constructor(private readonly deps: ContentCleanupLoopDeps) {}

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.arm(CLEANUP_FIRST_CHECK_MS);
  }

  stop(): void {
    this.stopped = true;
    this.cancelTimer?.();
    this.cancelTimer = null;
    this.deps.cleanup.stop();
  }

  /** Dọn ngay, không chờ nhịp kế (admin vừa bật hay vừa đổi số ngày). Lượt đang chạy tự thấy số mới nên không gọi chồng. */
  async runNow(): Promise<void> {
    const { cleanup, log, errors } = this.deps;
    if (cleanup.isRunning()) return;
    try {
      const run = await cleanup.run();
      if (run === null) return;
      if (run.githubFailed !== null) errors?.report({ kind: "external", tool: "translator", code: "github_failed", detail: run.githubFailed, source: "cleanup", userId: null });
      log(formatCleanupLine(run));
    } catch {
      if (this.stopped) return;
      errors?.report({ kind: "system", tool: "translator", code: "cleanup_failed", source: "cleanup", userId: null });
      try {
        log("[cleanup] FAIL internal");
      } catch {
        // log lỗi không được làm dừng vòng lặp
      }
    }
  }

  private arm(delayMs: number): void {
    this.cancelTimer = (this.deps.schedule ?? defaultSchedule)(() => void this.tick(), delayMs);
  }

  private async tick(): Promise<void> {
    if (this.isDue()) await this.runNow();
    if (!this.stopped) this.arm(CLEANUP_CHECK_MS);
  }

  private isDue(): boolean {
    const { store, clock } = this.deps;
    try {
      if (store.rule() === null) return false;
      const last = store.lastRun();
      return last === null || last.githubFailed !== null || vnDateOf(new Date(last.startedAt)) !== vnDateOf(clock.now());
    } catch {
      return false;
    }
  }
}
