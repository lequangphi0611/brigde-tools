import type { AutoLogOutcome, AutoLogStop } from "../domain/auto-log-run.ts";
import type { LogLineError } from "../domain/log-batch.ts";
import type { VnDate } from "../domain/vn-date.ts";

/** Kết quả lưu lại; `skipped` = đã xét, không có gì để báo (206 AC-4, AC-14). */
export type StoredAutoLogOutcome = AutoLogOutcome | "skipped";

/** Số liệu của một lần tự log đã xong. Chỉ mã và số đếm (206 AC-13). */
export interface AutoLogRunResult {
  readonly outcome: StoredAutoLogOutcome;
  readonly stopped: AutoLogStop | null;
  readonly loggedLines: number;
  readonly loggedMinutes: number;
  /** Dòng còn trong nháp lúc xong, không kể `uncertainLines`. */
  readonly leftLines: number;
  /** Dòng lần này gửi mà chưa rõ kết quả. */
  readonly uncertainLines: number;
  /** Dòng đã log mà Jira trả về sai ngày hoặc sai người. */
  readonly checkLines: number;
  /** Trong số đã log, dòng do tool tự để ngày (202). */
  readonly guessedLines: number;
  /** Còn thiếu bao nhiêu phút; chỉ có với `below_threshold`, `empty_draft`. */
  readonly missingMinutes: number | null;
}

/** Dòng Jira từ chối: câu lỗi, kèm nội dung lúc gửi. */
export interface AutoLogFailure {
  readonly entryId: number;
  readonly logTicket: string;
  readonly durationMinutes: number;
  readonly description: string;
  readonly error: LogLineError;
}

/** Một ngày nháp đã tới giờ hẹn của một người (`AutoLogRun`, 206). */
export interface AutoLogRun {
  readonly id: number;
  readonly userId: number;
  readonly date: VnDate;
  /** Giờ hẹn lúc nhận, ISO UTC. */
  readonly dueAt: string;
  readonly claimedAt: string;
  /** `waiting`: đợi tới lượt, đợi sửa xong hoặc đợi thử lại (`nextTryAt`). */
  readonly status: "waiting" | "running" | "done";
  readonly firstTriedAt: string | null;
  readonly nextTryAt: string | null;
  /** Lần chạy gần nhất bắt đầu lúc nào. */
  readonly startedAt: string | null;
  /** Lô ghi của lần chạy; có nghĩa là đã tới bước ghi. */
  readonly batchId: number | null;
  /** Số dòng định gửi, có cùng lúc với `batchId`. */
  readonly plannedLines: number | null;
  readonly finishedAt: string | null;
  readonly result: AutoLogRunResult | null;
}

/**
 * Lần tự log theo (người, ngày nháp) (206, ADR-0077 mục 4). Đồng bộ (SQLite). Mỗi ngày nháp tối đa một hàng: có hàng là ngày đó đã tới lượt, không
 * nhận lại. Gọi trong hay ngoài transaction đều được; `finish` ghi nhiều câu nên gọi trong một `UnitOfWork.run`.
 */
export interface AutoLogRunRepository {
  /** Nhận một ngày tới hạn. Đã có hàng → `false`, không đổi gì. */
  claim(userId: number, date: VnDate, dueAt: string, claimedAt: string): boolean;
  of(userId: number, date: VnDate): AutoLogRun | null;
  find(id: number): AutoLogRun | null;
  /** Hàng chưa xong của mọi người, theo người rồi ngày tăng dần. */
  open(): AutoLogRun[];
  /** Hàng đang đợi của một người, ngày tăng dần. */
  waitingOf(userId: number): AutoLogRun[];
  /** Các ngày từ `from` trở đi đã có hàng, bất kể trạng thái. */
  datesFrom(userId: number, from: VnDate): VnDate[];
  /** Bỏ hàng: giờ hẹn mới của ngày đó được nhận lại. */
  remove(id: number): void;
  start(id: number, at: string): void;
  /** Đã mở lô ghi. Gọi trong transaction mở lô. */
  attachBatch(id: number, batchId: number, plannedLines: number): void;
  /** Về đợi, gỡ lô (nếu có). `retry: null` = không phải vì Jira lỗi, đếm lại từ đầu. */
  wait(id: number, retry: { readonly firstTriedAt: string; readonly nextTryAt: string } | null): void;
  finish(id: number, result: AutoLogRunResult, failures: readonly AutoLogFailure[], at: string): void;
  failuresOf(id: number): AutoLogFailure[];
  /** Kết quả có gì để báo, chưa đóng, xong từ `since` trở đi; ngày tăng dần. */
  unseen(userId: number, since: string): AutoLogRun[];
  /** Đóng các kết quả của chính người này; id lạ bị bỏ qua. Idempotent. */
  dismiss(userId: number, ids: readonly number[], at: string): void;
}
