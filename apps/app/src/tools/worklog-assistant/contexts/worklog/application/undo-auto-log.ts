import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { JiraGateway, JiraIdentity, JiraIssueRead, JiraWorklogDelete, JiraWorklogEntryRead } from "../../../shared/ports/jira-gateway.port.ts";
import { deleteFailureOf, isAsLogged, isSameWork, isUndoOpen } from "../domain/auto-log-undo.ts";
import { jiraBrowseUrlOf } from "../domain/jira-issue-key.ts";
import type { LogBatchStop, LogLineError } from "../domain/log-batch.ts";
import type { VnDate } from "../domain/vn-date.ts";
import { DRAFT_LIMITS, type DraftEntryWrite } from "../domain/worklog-draft.ts";
import { autoLogResultOf, type AutoLogResultDto } from "./auto-log-results.ts";
import type { AutoLogRunRepository } from "./auto-log-run-repository.port.ts";
import { LOG_BATCH_CALL_TIMEOUT_MS, LOG_BATCH_DEADLINE_MS, withoutEmptyMessages } from "./draft-batch-writer.ts";
import type { DraftRepository } from "./draft-repository.port.ts";
import type { EditExampleRepository } from "./edit-example-repository.port.ts";
import type { JiraCredential, JiraCredentials } from "./jira-credentials.ts";
import { checkJiraIdentity } from "./jira-identity-check.ts";
import type { JiraCheckDto } from "./jira-issue-check.ts";
import { jiraLine } from "./jira-line.ts";
import type { LogBatchGate } from "./log-batch-gate.ts";
import type { LoggedUndoLine, LoggedWorklogRecord, LoggedWorklogRepository } from "./logged-worklog-repository.port.ts";
import type { ShortDayTracker } from "./short-day-tracker.ts";

/**
 * Vì sao tool không xoá worklog này (207): `changed` = Jira đang ghi khác lúc tool log; `gone` = không còn thấy trên Jira từ trước; `draft_full` = nháp
 * ngày đó đã đủ số dòng, không có chỗ trả lại.
 */
export type UndoKeptReason = "changed" | "gone" | "draft_full";

/**
 * Kết quả một dòng. `undone`: worklog đã rời Jira, dòng đã về nháp. `kept`: tool không gửi lệnh xoá. `failed`: chắc chắn còn trên Jira. `uncertain`: đã gửi
 * lệnh xoá mà chưa rõ; dòng nằm ở nháp với dấu chưa rõ. `not_attempted`: chưa tới lượt.
 */
export interface UndoLineResultDto {
  readonly issueKey: string;
  /** Ngày của worklog, cũng là ngày nháp nhận lại dòng. */
  readonly date: VnDate;
  readonly minutes: number;
  /** Mô tả lúc log, để phân biệt hai dòng cùng ticket trên màn (207f). Không ghi vào log. */
  readonly description: string;
  readonly issueUrl: string;
  readonly status: "undone" | "kept" | "failed" | "uncertain" | "not_attempted";
  readonly reason?: UndoKeptReason;
  readonly error?: LogLineError;
}

export interface UndoAutoLogDto {
  readonly results: readonly UndoLineResultDto[];
  readonly stopped: LogBatchStop | null;
  /** Các ngày nháp đã đổi và phiên bản mới. */
  readonly days: readonly { readonly date: VnDate; readonly version: number }[];
  /** Kết quả tự log của ngày đó sau khi hoàn tác. */
  readonly result: AutoLogResultDto | null;
}

export type UndoAutoLogResult =
  | { readonly ok: true; readonly undo: UndoAutoLogDto }
  | { readonly ok: false; readonly error: "result_not_found" | "undo_expired" | "nothing_to_undo" | "batch_in_progress" | "jira_url_not_set" | "not_connected" }
  | { readonly ok: false; readonly error: "needs_reentry"; readonly reason?: "identity_changed" }
  | { readonly ok: false; readonly error: "jira_check_failed"; readonly check: JiraCheckDto };

export interface UndoAutoLogDeps {
  readonly runs: Pick<AutoLogRunRepository, "find" | "dismiss">;
  readonly logged: Pick<LoggedWorklogRepository, "undoLinesOf" | "undoCountsOf" | "startUndo" | "cancelUndo" | "finishUndo">;
  readonly drafts: Pick<DraftRepository, "entryOf" | "entriesOfDates" | "versionsOf" | "setVersion" | "countOf" | "writeDays" | "deleteEntry" | "setUncertain">;
  /** Ví dụ sửa sinh ra từ dòng đã hoàn tác không còn đáng học (099). */
  readonly examples: Pick<EditExampleRepository, "deleteOfLogged">;
  readonly credentials: Pick<JiraCredentials, "forUser" | "reportUnauthorized" | "reportIdentity">;
  readonly gateway: Pick<JiraGateway, "whoAmI" | "readWorklog" | "readIssue" | "deleteWorklog">;
  readonly gate: Pick<LogBatchGate, "tryEnter" | "leave">;
  readonly shortDays: Pick<ShortDayTracker, "invalidate">;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly log: (line: string) => void;
  /** Đồng hồ đơn điệu (ms) cho hạn tổng và trường `ms` của dòng log; mặc định `performance.now`. */
  readonly elapsedMs?: () => number;
}

/** Kết luận của một dòng, và có phải dừng cả lần hoàn tác không. */
interface LineOutcome {
  readonly status: UndoLineResultDto["status"];
  readonly reason?: UndoKeptReason;
  readonly error?: LogLineError;
  readonly stop?: LogBatchStop | null;
}

/** Dòng nháp đã trả lại của lần xoá đang chạy. `added` = vừa thêm ở lần này, nên bỏ đi được nếu Jira từ chối. */
interface ReturnedLine {
  readonly entryId: number;
  readonly added: boolean;
}

/**
 * Hoàn tác một lần tự log của chính người gọi (207, ADR-0077 mục 7, `POST /auto-log/results/undo`): xoá đúng các worklog lần đó tạo rồi trả dòng về nháp.
 *
 * Trong cổng một lô của người đó, sau khi kiểm danh tính, từng worklog theo thứ tự đã log: đọc trên Jira, **chỉ xoá khi nó còn y như tool đã ghi** →
 * trả dòng về nháp, mang dấu giữ và dấu chưa rõ, cùng transaction với ý định xoá → gửi một lệnh xoá → Jira chắc chắn đã xoá thì bỏ dấu chưa rõ; chắc
 * chắn chưa thì lấy dòng ra khỏi nháp; còn lại đọc lại một lần. Vẫn chưa rõ thì để nguyên dấu và dừng. Vì dòng về nháp **trước** lệnh xoá nên app tắt lúc
 * nào cũng không mất giờ công, và dấu chưa rõ chặn việc log trùng. Signal của request không huỷ: đã bắt đầu thì chạy tới cùng.
 */
export class UndoAutoLog {
  constructor(private readonly deps: UndoAutoLogDeps) {}

  async undo(userId: number, runId: number): Promise<UndoAutoLogResult> {
    if (!this.deps.gate.tryEnter(userId)) return { ok: false, error: "batch_in_progress" };
    try {
      return await this.run(userId, runId);
    } finally {
      this.deps.gate.leave(userId);
    }
  }

  private async run(userId: number, runId: number): Promise<UndoAutoLogResult> {
    const run = this.deps.runs.find(runId);
    if (run === null || run.userId !== userId || run.status !== "done" || run.finishedAt === null || run.batchId === null) return { ok: false, error: "result_not_found" };
    const lines = this.deps.logged.undoLinesOf(userId, run.batchId).filter((l) => l.state !== "closed");
    if (lines.length === 0) return { ok: false, error: "nothing_to_undo" };
    if (!isUndoOpen(run.finishedAt, this.deps.clock.now())) return { ok: false, error: "undo_expired" };
    const credential = this.deps.credentials.forUser(userId);
    if (!credential.ok) return { ok: false, error: credential.reason };
    const identity = await checkJiraIdentity(this.deps, credential, LOG_BATCH_CALL_TIMEOUT_MS);
    if (!identity.ok) return identity.error === "identity_check_failed" ? { ok: false, error: "jira_check_failed", check: identity.check } : identity;

    const elapsed = this.deps.elapsedMs ?? (() => performance.now());
    const started = elapsed();
    const versions = new Map<VnDate, number>();
    const results: UndoLineResultDto[] = [];
    let stopped: LogBatchStop | null = null;
    for (const { loggedEntryId } of lines) {
      // Đọc lại bản ghi: chuyển ngày worklog (204) không vào cổng này, có thể vừa xong ở tab khác.
      const line = this.deps.logged.undoLinesOf(userId, run.batchId).find((l) => l.loggedEntryId === loggedEntryId)!;
      const { record } = line;
      const base = { issueKey: record.issueKey, date: record.date, minutes: Math.round(record.timeSpentSeconds / 60), description: record.comment, issueUrl: jiraBrowseUrlOf(credential.baseUrl, record.issueKey) };
      // Phải còn đủ giờ cho trọn lần đọc và lần xoá.
      if (stopped === null && LOG_BATCH_DEADLINE_MS - (elapsed() - started) < 2 * LOG_BATCH_CALL_TIMEOUT_MS) stopped = "deadline";
      if (stopped !== null) {
        results.push({ ...base, status: "not_attempted" });
        continue;
      }
      const { stop, error, ...outcome } = await this.undoLine(credential, identity.identity, line, versions, elapsed);
      stopped = stop ?? null;
      results.push({ ...base, ...outcome, ...(error === undefined ? {} : { error: withoutEmptyMessages(error) }) });
    }

    const count = (status: UndoLineResultDto["status"]) => results.filter((r) => r.status === status).length;
    const touched = count("undone") + count("uncertain");
    if (touched > 0) {
      this.deps.shortDays.invalidate(userId);
      this.quietly(() => this.deps.unitOfWork.run(() => this.deps.runs.dismiss(userId, [runId], this.deps.clock.now().toISOString()))); // người dùng đã thấy kết quả này
    }
    this.safeLog(
      `[worklog] AUTO_LOG_UNDO user=${userId} lines=${results.length} undone=${count("undone")} kept=${count("kept")} failed=${count("failed")} uncertain=${count("uncertain")} skipped=${count("not_attempted")} stopped=${stopped ?? "-"} ms=${Math.max(0, Math.round(elapsed() - started))}`,
    );
    return {
      ok: true,
      undo: { results, stopped, days: [...versions].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, version]) => ({ date, version })), result: autoLogResultOf(run, this.deps.logged, this.deps.clock.now()) },
    };
  }

  private async undoLine(credential: JiraCredential, me: JiraIdentity, line: LoggedUndoLine, versions: Map<VnDate, number>, elapsed: () => number): Promise<LineOutcome> {
    const { record } = line;
    const { userId } = credential;
    const adds = line.state === "none";
    if (adds && this.deps.drafts.countOf(userId, record.date) >= DRAFT_LIMITS.entriesPerDay) return { status: "kept", reason: "draft_full" };

    const read = await this.readWorklog(credential, record);
    if (read.kind === "not_found") {
      if (adds) return { status: "kept", reason: "gone" };
      // Lần trước đã gửi lệnh xoá mà chưa rõ: giờ không còn thấy.
      if (!(await this.canSeeIssue(credential, record))) return { status: "uncertain", error: { kind: "not_found" } };
      return this.settle(userId, line, line.draftEntryId!, versions);
    }
    if (read.kind !== "ok") return { status: adds ? "failed" : "uncertain", ...readFailureOf(read) };
    if (!isAsLogged(record, read, me)) return { status: "kept", reason: "changed" };

    let returned: ReturnedLine;
    try {
      returned = this.returnToDraft(userId, line, versions);
    } catch {
      return { status: "not_attempted", stop: "storage" }; // chưa gửi gì
    }

    const sentAt = elapsed();
    const deleted = await this.deleteWorklog(credential, record);
    if (deleted.kind === "deleted") {
      this.safeLog(jiraLine.worklogDelete(userId, deleted, null, elapsed() - sentAt));
      return this.settle(userId, line, returned.entryId, versions);
    }
    const { certainty, stop, error } = deleteFailureOf(deleted);
    if (stop === "unauthorized") this.quietly(() => this.deps.credentials.reportUnauthorized(credential));
    const after = certainty === "not_sent" ? null : await this.readBack(credential, record);
    this.safeLog(jiraLine.worklogDelete(userId, deleted, after, elapsed() - sentAt));
    if (after === "gone") return this.settle(userId, line, returned.entryId, versions);
    // Chỉ lấy dòng ra khỏi nháp khi chắc chắn worklog còn trên Jira, không thì có thể mất giờ công ở cả hai nơi.
    if (certainty !== "not_sent" && !(certainty === "refused" && after === "present")) return { status: "uncertain", error, stop: "uncertain" };
    if (!this.takeBack(userId, line, returned, versions)) return { status: "uncertain", error: { kind: "storage" }, stop: "storage" };
    return { status: "failed", error, stop };
  }

  /** Trước lệnh xoá, trong một transaction: dòng về cuối nháp của ngày (giữ lại, chưa rõ) và ý định xoá. Dòng đã trả từ lần trước thì dùng lại. */
  private returnToDraft(userId: number, line: LoggedUndoLine, versions: Map<VnDate, number>): ReturnedLine {
    if (line.state === "unsure") return { entryId: line.draftEntryId!, added: false };
    const { date } = line.record;
    const { entryId, version } = this.deps.unitOfWork.run(() => {
      const entries = this.deps.drafts.entriesOfDates(userId, [date]);
      const position = entries.reduce((max, e) => Math.max(max, e.position), -1) + 1;
      const next = (this.deps.drafts.versionsOf(userId, [date]).get(date) ?? 0) + 1;
      const [ids] = this.deps.drafts.writeDays(userId, [{ date, version: next, entries: [...entries, draftLineOf(line.record, position)] }], this.deps.clock.now().toISOString());
      const id = ids!.at(-1)!;
      this.deps.logged.startUndo(line.loggedEntryId, id);
      return { entryId: id, version: next };
    });
    versions.set(date, version);
    return { entryId, added: true };
  }

  /**
   * Worklog chắc chắn đã rời Jira: dòng nháp thành dòng thường (vẫn giữ lại). Dòng đã bị gộp hay sửa từ lần trước thì giữ dấu chưa rõ, vì dấu đó có thể là của
   * dòng khác gộp vào. Bỏ dấu thì tăng phiên bản ngày: tab còn thấy dấu cũ mà bấm "đã có trên Jira, xoá khỏi nháp" thì bị từ chối, không mất giờ công. Lưu lỗi thì dấu cũng ở lại, người dùng tự kiểm.
   */
  private settle(userId: number, line: LoggedUndoLine, entryId: number, versions: Map<VnDate, number>): LineOutcome {
    try {
      const cleared = this.deps.unitOfWork.run(() => {
        const at = this.deps.clock.now().toISOString();
        this.deps.logged.finishUndo(line.loggedEntryId, at);
        this.deps.examples.deleteOfLogged(userId, line.loggedEntryId);
        const entry = this.deps.drafts.entryOf(userId, entryId); // người dùng có thể đã chuyển dòng sang ngày khác
        if (entry === null || !isSameWork(entry, line.record)) return null;
        const version = (this.deps.drafts.versionsOf(userId, [entry.date]).get(entry.date) ?? 0) + 1;
        this.deps.drafts.setUncertain(userId, [entryId], false);
        this.deps.drafts.setVersion(userId, entry.date, version, at);
        return { date: entry.date, version };
      });
      if (cleared !== null) versions.set(cleared.date, cleared.version);
      return { status: "undone" };
    } catch {
      return { status: "uncertain", error: { kind: "storage" }, stop: "storage" };
    }
  }

  /** Worklog chắc chắn còn trên Jira: lấy lại dòng vừa trả. Dòng trả từ lần trước thì để yên, người dùng có thể đã sửa nó. `false` = không lưu được. */
  private takeBack(userId: number, line: LoggedUndoLine, returned: ReturnedLine, versions: Map<VnDate, number>): boolean {
    if (!returned.added) return true;
    const { date } = line.record;
    try {
      const version = this.deps.unitOfWork.run(() => {
        const next = (this.deps.drafts.versionsOf(userId, [date]).get(date) ?? 0) + 1;
        if (!this.deps.drafts.deleteEntry(userId, returned.entryId, next, this.deps.clock.now().toISOString())) throw new Error("draft entry missing"); // cổng đang giữ nên không thể mất
        this.deps.logged.cancelUndo(line.loggedEntryId);
        return next;
      });
      versions.set(date, version);
      return true;
    } catch {
      return false;
    }
  }

  /** Sau một lệnh xoá chưa rõ, đọc lại đúng một lần. */
  private async readBack(credential: JiraCredential, record: LoggedWorklogRecord): Promise<"gone" | "present" | "unknown"> {
    const read = await this.readWorklog(credential, record);
    if (read.kind === "ok") return "present";
    return read.kind === "not_found" && (await this.canSeeIssue(credential, record)) ? "gone" : "unknown";
  }

  /** Jira trả 404 cả khi người dùng không còn xem được ticket: chỉ khi ticket còn xem được thì "không có worklog" mới là thật. */
  private async canSeeIssue(credential: JiraCredential, record: LoggedWorklogRecord): Promise<boolean> {
    let read: JiraIssueRead;
    try {
      read = await this.deps.gateway.readIssue(credential.baseUrl, credential.token, record.issueKey, { timeoutMs: LOG_BATCH_CALL_TIMEOUT_MS });
    } catch {
      return false;
    }
    return read.kind === "ok";
  }

  private async readWorklog(credential: JiraCredential, record: LoggedWorklogRecord): Promise<JiraWorklogEntryRead> {
    let read: JiraWorklogEntryRead;
    try {
      read = await this.deps.gateway.readWorklog(credential.baseUrl, credential.token, record.issueKey, record.jiraWorklogId, { timeoutMs: LOG_BATCH_CALL_TIMEOUT_MS });
    } catch {
      return { kind: "unreachable", reason: "network" }; // message có thể chứa token/địa chỉ
    }
    if (read.kind === "unauthorized") this.quietly(() => this.deps.credentials.reportUnauthorized(credential));
    return read;
  }

  private async deleteWorklog(credential: JiraCredential, record: LoggedWorklogRecord): Promise<JiraWorklogDelete> {
    try {
      return await this.deps.gateway.deleteWorklog(credential.baseUrl, credential.token, record.issueKey, record.jiraWorklogId, { timeoutMs: LOG_BATCH_CALL_TIMEOUT_MS });
    } catch {
      return { kind: "unreachable", reason: "network" }; // không rõ request đã tới Jira chưa → đọc lại
    }
  }

  private safeLog(line: string): void {
    this.quietly(() => this.deps.log(line));
  }

  /** Việc phụ: lỗi ở đây không được che kết quả của lệnh xoá đã gửi. */
  private quietly(fn: () => void): void {
    try {
      fn();
    } catch {
      // bỏ qua
    }
  }
}

/** Dòng nháp trả lại từ bản ghi đã log: nội dung như lúc log, giữ lại để không bị tự log lần nữa, chưa rõ cho tới khi Jira xoá xong. */
function draftLineOf(record: LoggedWorklogRecord, position: number): DraftEntryWrite {
  return {
    id: null,
    date: record.date,
    position,
    logTicket: record.issueKey,
    workRef: record.workRef,
    durationMinutes: Math.round(record.timeSpentSeconds / 60),
    description: record.comment,
    ticketSource: record.ticketSource,
    aiOrigin: record.aiOrigin,
    dateGuessed: false,
    held: true,
    uncertain: true,
  };
}

/** Không đọc được worklog nên không xoá. Chỉ 403 là lỗi riêng của ticket đó; còn lại là lỗi chung, dừng. */
function readFailureOf(read: Exclude<JiraWorklogEntryRead, { readonly kind: "ok" | "not_found" }>): Pick<LineOutcome, "error" | "stop"> {
  switch (read.kind) {
    case "forbidden":
      return { error: { kind: "forbidden" } };
    case "unauthorized":
      return { error: { kind: "unauthorized" }, stop: "unauthorized" };
    case "redirect":
    case "http":
      return { error: { kind: read.kind, status: read.status }, stop: "unreachable" };
    case "not_jira":
      return { error: { kind: "not_jira" }, stop: "unreachable" };
    case "unreachable":
      return { error: { kind: "unreachable", reason: read.reason }, stop: "unreachable" };
  }
}
