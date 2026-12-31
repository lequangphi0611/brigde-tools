import type { LogBatchStop } from "../domain/log-batch.ts";
import type { VnDate } from "../domain/vn-date.ts";
import type { AiOrigin, TicketSource } from "../domain/worklog-draft.ts";

/** Một dòng nháp đã log lên Jira (096 D-10): cặp (nháp AI → bản đã log) cho 099, worklog id cho sửa/xoá sau MVP. Riêng tư: không route nào đọc. */
export interface LoggedWorklogRecord {
  readonly ownerUserId: number;
  readonly batchId: number;
  readonly draftEntryId: number;
  readonly date: VnDate;
  readonly issueKey: string;
  readonly jiraWorklogId: string;
  /** Chuỗi `started` đã gửi lên Jira (204: lần gửi gần nhất, khi worklog được chuyển ngày trong tool). */
  readonly started: string;
  readonly timeSpentSeconds: number;
  readonly comment: string;
  readonly workRef: string | null;
  readonly ticketSource: TicketSource | null;
  /** Bộ rule đang dùng lúc kiểm dòng (vắng → `null`). */
  readonly ruleSetId: number | null;
  readonly ruleVersion: number | null;
  /** `aiOrigin` của dòng nháp, nguyên văn. */
  readonly aiOrigin: AiOrigin | null;
  /** Cảnh báo đọc lại (D-6), theo thứ tự `day`, `author`. */
  readonly verify: readonly ("day" | "author")[];
  readonly loggedAt: string;
}

/** Số đếm khi một lô xong (096 D-10, D-11). Không nội dung. */
export interface LogBatchCounts {
  readonly finishedAt: string;
  readonly lines: number;
  readonly logged: number;
  readonly failed: number;
  readonly uncertain: number;
  readonly notAttempted: number;
  readonly stopped: LogBatchStop | null;
  readonly verifyWarnings: number;
  readonly aiLines: number;
  readonly keptTicket: number;
  readonly g2Seconds: number | null;
}

/** Cách log của một lô (206 AC-13): `manual` = sau hộp xác nhận, `scheduled` = tự log theo lịch. Số đo G2, G3 chỉ tính `manual`. */
export type LogTrigger = "manual" | "scheduled";

/** (206) Một lô đã làm tới đâu, đọc lại sau khi app tắt giữa chừng. */
export interface LogBatchProgress {
  readonly loggedLines: number;
  readonly loggedMinutes: number;
  /** Dòng đã log mà Jira trả về sai ngày hoặc sai người. */
  readonly checkLines: number;
  /** Dòng nháp đã gửi mà chưa biết kết quả. */
  readonly sendingEntryId: number | null;
}

/** (206) Worklog của một lô mà Jira trả về lệch so với dòng nháp. */
export interface LoggedMismatch {
  readonly issueKey: string;
  readonly checks: readonly ("day" | "author")[];
}

/** (207) Một worklog của lô kèm tình trạng hoàn tác. */
export interface LoggedUndoLine {
  readonly loggedEntryId: number;
  readonly record: LoggedWorklogRecord;
  /**
   * `none`: worklog còn nguyên với tool. `unsure`: đã gửi lệnh xoá mà chưa rõ kết quả, và dòng nháp trả lại (`draftEntryId`) vẫn đang mang dấu chưa rõ.
   * `closed`: đã hoàn tác xong, hoặc người dùng đã tự quyết dòng nháp chưa rõ đó; không đụng tới nữa.
   */
  readonly state: "none" | "unsure" | "closed";
  readonly draftEntryId: number | null;
}

/** (207) Số đếm hoàn tác của một lô. */
export interface LoggedUndoCounts {
  readonly undoneLines: number;
  readonly undoneMinutes: number;
  /** Đã gửi lệnh xoá mà chưa rõ, và người dùng chưa tự quyết. */
  readonly uncertainLines: number;
  /** Worklog còn hoàn tác được: chưa đụng tới, hoặc chưa rõ. */
  readonly openLines: number;
}

/** Một lô đã ghi (chỉ test đọc). */
export interface LogBatchRow {
  readonly id: number;
  readonly ownerUserId: number;
  readonly trigger: LogTrigger;
  readonly startedAt: string;
  /** `null` khi lô chưa xong. */
  readonly counts: LogBatchCounts | null;
}

/** Tối đa số worklog id mỗi lần `commentsOf` (097 D-3). */
export const MAX_COMMENTS_LOOKUP = 200;

/**
 * Lô log và dòng đã log (096 D-10). Đồng bộ (SQLite). `recordLogged` gọi trong cùng `UnitOfWork` với xoá dòng nháp. Không route nào đọc nguyên bản ghi (097: `commentsOf` chỉ để so trùng lúc xem trước;
 * 206: `mismatchesOf` cho chính chủ xem lại lần tự log);
 * `loggedEntriesOf`/`batchesOf` chỉ cho test. `aiOrigin` đọc ra hỏng → `StorageError("corrupt")`.
 */
export interface LoggedWorklogRepository {
  /** Mở một lô (ngay sau khi kiểm định danh); trả id. `startedAt`: ISO UTC từ `Clock`. */
  startBatch(ownerUserId: number, startedAt: string, trigger: LogTrigger): number;
  /** (206) Dòng nháp sắp gửi lên Jira (`null` = đã biết kết quả). Gọi trong cùng `UnitOfWork` với dấu chưa rõ của dòng. */
  setSending(batchId: number, draftEntryId: number | null): void;
  /** (206) Đọc lại từ các bản ghi đã lưu, không từ số đếm của `finishBatch`. */
  progressOf(batchId: number): LogBatchProgress;
  /** (206) Theo thứ tự đã log; chỉ lô của chính người này. Worklog đã hoàn tác thì bỏ (207). */
  mismatchesOf(ownerUserId: number, batchId: number): LoggedMismatch[];
  /** (207) Theo thứ tự đã log; chỉ lô của chính người này. */
  undoLinesOf(ownerUserId: number, batchId: number): LoggedUndoLine[];
  undoCountsOf(batchId: number): LoggedUndoCounts;
  /** (207) Sắp gửi lệnh xoá worklog này; `draftEntryId` = dòng nháp đã trả lại, mang dấu chưa rõ. Gọi trong cùng `UnitOfWork` với dòng nháp đó. */
  startUndo(loggedEntryId: number, draftEntryId: number): void;
  /** (207) Jira chắc chắn chưa xoá: về như chưa đụng tới. */
  cancelUndo(loggedEntryId: number): void;
  /** (207) Worklog chắc chắn đã rời Jira. */
  finishUndo(loggedEntryId: number, at: string): void;
  /** Trả id của bản ghi (099: tham chiếu từ ví dụ sửa). */
  recordLogged(record: LoggedWorklogRecord): number;
  finishBatch(batchId: number, counts: LogBatchCounts): void;
  /**
   * (204 D-6) Worklog đã được chuyển ngày trên Jira: `date` và `started` của bản ghi **của chính người này** theo ngày mới, để nơi dùng sau
   * (hoàn tác lần log) biết ngày đúng. Worklog log tay không có bản ghi → không làm gì.
   */
  recordMoved(ownerUserId: number, jiraWorklogId: string, date: VnDate, started: string): void;
  /**
   * (097 D-3) Comment đã gửi của các worklog id thuộc **chính** người này (id của người khác hoặc không có → không có mục). Tối đa
   * `MAX_COMMENTS_LOOKUP` id mỗi lần (vượt → chỉ xét các id đầu). Comment chỉ dùng để so trùng, không ra HTTP.
   */
  commentsOf(ownerUserId: number, jiraWorklogIds: readonly string[]): Map<string, string>;
  /** Chỉ test: dòng đã log của người này theo id. */
  loggedEntriesOf(ownerUserId: number): LoggedWorklogRecord[];
  /** Chỉ test: lô của người này theo id. */
  batchesOf(ownerUserId: number): LogBatchRow[];
}
