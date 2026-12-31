import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { isAutoLogLate, type AutoLogOutcome, type AutoLogStop } from "../domain/auto-log-run.ts";
import { isUndoOpen } from "../domain/auto-log-undo.ts";
import { vnDateOf, type VnDate } from "../domain/vn-date.ts";
import { draftDateOf } from "../domain/worklog-draft.ts";
import type { AutoLogRun, AutoLogRunRepository } from "./auto-log-run-repository.port.ts";
import type { LoggedMismatch, LoggedUndoCounts, LoggedWorklogRepository } from "./logged-worklog-repository.port.ts";

/** Kết quả chưa đóng cũ hơn mức này thì thôi hiện ở banner; trang ngày vẫn giữ. */
export const AUTO_LOG_RESULT_SHOWN_MS = 31 * 24 * 60 * 60_000;

/** Kết quả tự log của một ngày nháp (206). Chỉ mã, số đếm và thời điểm: không ticket, mô tả hay địa chỉ Jira. */
export interface AutoLogResultDto {
  readonly id: number;
  readonly date: VnDate;
  readonly outcome: AutoLogOutcome;
  /** Giờ hẹn và lúc chạy thật, ISO UTC. */
  readonly dueAt: string;
  readonly ranAt: string;
  /** App không chạy lúc tới giờ hẹn nên log bù. */
  readonly late: boolean;
  readonly loggedLines: number;
  readonly loggedMinutes: number;
  readonly leftLines: number;
  readonly uncertainLines: number;
  readonly checkLines: number;
  readonly missingMinutes: number | null;
  readonly stopped: AutoLogStop | null;
  /** (207) `null` khi lần đó không log dòng nào. */
  readonly undo: AutoLogUndoDto | null;
}

/** Tình trạng hoàn tác của một lần tự log (207). */
export interface AutoLogUndoDto {
  /** Còn worklog hoàn tác được và còn trong hạn. */
  readonly available: boolean;
  readonly undoneLines: number;
  readonly undoneMinutes: number;
  /** Đã gửi lệnh xoá mà chưa rõ Jira đã xoá chưa. */
  readonly uncertainLines: number;
  /** Số dòng còn để thử: chưa đụng tới và chưa rõ. Ít hơn `loggedLines` khi đã hoàn tác bớt hay người dùng đã tự quyết dòng chưa rõ. */
  readonly openLines: number;
}

/** Kết quả cho trang ngày: thêm ticket mà Jira trả về sai ngày hay sai người. */
export interface AutoLogDayResultDto extends AutoLogResultDto {
  readonly checks: readonly LoggedMismatch[];
}

/** `null` khi chưa có kết quả, hoặc lần đó không có gì để báo. */
export function autoLogResultOf(run: AutoLogRun | null, logged: Pick<LoggedWorklogRepository, "undoCountsOf">, now: Date): AutoLogResultDto | null {
  if (run === null || run.result === null || run.finishedAt === null || run.result.outcome === "skipped") return null;
  const { outcome, loggedLines, loggedMinutes, leftLines, uncertainLines, checkLines, missingMinutes, stopped } = run.result;
  return {
    id: run.id, date: run.date, outcome, dueAt: run.dueAt, ranAt: run.startedAt ?? run.finishedAt, late: isAutoLogLate(run.dueAt, run.claimedAt),
    loggedLines, loggedMinutes, leftLines, uncertainLines, checkLines, missingMinutes, stopped,
    undo: loggedLines === 0 || run.batchId === null ? null : undoOf(logged.undoCountsOf(run.batchId), isUndoOpen(run.finishedAt, now)),
  };
}

const undoOf = (c: LoggedUndoCounts, open: boolean): AutoLogUndoDto => ({ available: open && c.openLines > 0, undoneLines: c.undoneLines, undoneMinutes: c.undoneMinutes, uncertainLines: c.uncertainLines, openLines: c.openLines });

export interface AutoLogResultsDeps {
  readonly runs: Pick<AutoLogRunRepository, "of" | "unseen" | "dismiss">;
  readonly logged: Pick<LoggedWorklogRepository, "mismatchesOf" | "undoCountsOf">;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

/** Kết quả tự log của chính người gọi (206 AC-11): cho banner, trang ngày, và đóng banner ở mọi máy. Chỉ đọc và ghi DB. */
export class AutoLogResults {
  constructor(private readonly deps: AutoLogResultsDeps) {}

  /** Các kết quả chưa đóng, ngày cũ trước. */
  unseen(userId: number): AutoLogResultDto[] {
    const now = this.deps.clock.now();
    const since = new Date(now.getTime() - AUTO_LOG_RESULT_SHOWN_MS).toISOString();
    return this.deps.runs.unseen(userId, since).flatMap((run) => autoLogResultOf(run, this.deps.logged, now) ?? []);
  }

  ofDay(userId: number, rawDate: string): { readonly ok: true; readonly result: AutoLogDayResultDto | null } | { readonly ok: false; readonly error: "invalid_date" } {
    const date = draftDateOf(rawDate, vnDateOf(this.deps.clock.now()));
    if (date === null) return { ok: false, error: "invalid_date" };
    const run = this.deps.runs.of(userId, date);
    const result = autoLogResultOf(run, this.deps.logged, this.deps.clock.now());
    if (result === null || run === null) return { ok: true, result: null };
    return { ok: true, result: { ...result, checks: run.batchId === null ? [] : this.deps.logged.mismatchesOf(userId, run.batchId) } };
  }

  /** Id lạ, của người khác hay đã đóng thì bỏ qua. */
  dismiss(userId: number, ids: readonly number[]): void {
    this.deps.unitOfWork.run(() => this.deps.runs.dismiss(userId, ids, this.deps.clock.now().toISOString()));
  }
}
