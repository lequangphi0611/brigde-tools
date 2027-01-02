import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { JiraGateway, JiraWorklog, JiraWorklogEntryRead, JiraWorklogStarted, JiraWorklogUpdate } from "../../../shared/ports/jira-gateway.port.ts";
import { isJiraIssueKey } from "../domain/jira-issue-key.ts";
import { isJiraWorklogId } from "../domain/jira-worklog.ts";
import { writeFailureOf, type LogLineError } from "../domain/log-batch.ts";
import { isMyWorklog } from "../domain/my-worklogs.ts";
import { parseVnDate, vnDateOf, type VnDate } from "../domain/vn-date.ts";
import { movedChecksOf, movedStartedOf, worklogDateOf, type MovedCheck } from "../domain/worklog-move.ts";
import type { JiraCredential, JiraCredentials } from "./jira-credentials.ts";
import { checkJiraIdentity } from "./jira-identity-check.ts";
import { jiraCheckOf, type JiraCheckDto } from "./jira-issue-check.ts";
import { jiraLine } from "./jira-line.ts";
import type { LoggedWorklogRepository } from "./logged-worklog-repository.port.ts";
import type { ShortDayTracker } from "./short-day-tracker.ts";

/** Thời gian chờ tối đa của mỗi lời gọi Jira khi chuyển ngày (204 D-3); một lần chuyển có tối đa bốn lời gọi. */
export const MOVE_WORKLOG_CALL_TIMEOUT_MS = 10_000;

/** Thân `POST /worklogs/move` đã qua kiểm dạng ở HTTP (204). */
export interface MoveLoggedWorklogCommand {
  readonly worklogId: string;
  readonly issueKey: string;
  /** Ngày người dùng đang thấy worklog. */
  readonly fromDate: string;
  readonly toDate: string;
}

/** Lỗi của lần chuyển: như một lần ghi (096), thêm `not_applied` = Jira nhận mà ngày không đổi. */
export type MoveWorklogError = LogLineError | { readonly kind: "not_applied" };

/**
 * Kết quả sau khi đã tới bước sửa (204, response `200`).
 * - `moved`: Jira đang ghi ngày mới. `changed: false` = Jira đã ở ngày mới từ trước, không sửa gì. `warnings`: giờ hay mô tả khác lúc trước.
 * - `failed`: chắc chắn chưa chuyển. `uncertain`: không rõ; `jiraDate` = ngày Jira đang ghi lúc đọc lại, `null` khi không đọc lại được.
 *   Chuyển lại là an toàn trong cả hai trường hợp.
 */
export type MoveWorklogOutcome =
  | { readonly status: "moved"; readonly changed: boolean; readonly warnings: readonly MovedCheck[] }
  | { readonly status: "failed"; readonly error: MoveWorklogError }
  | { readonly status: "uncertain"; readonly error: MoveWorklogError; readonly jiraDate: VnDate | null };

export type MoveLoggedWorklogResult =
  | { readonly ok: true; readonly outcome: MoveWorklogOutcome }
  | { readonly ok: false; readonly error: "invalid_input" | "invalid_date" | "move_in_progress" | "jira_url_not_set" | "not_connected" | "worklog_not_found" | "worklog_restricted" }
  | { readonly ok: false; readonly error: "needs_reentry"; readonly reason?: "identity_changed" }
  | { readonly ok: false; readonly error: "worklog_changed"; readonly date: VnDate }
  | { readonly ok: false; readonly error: "jira_check_failed"; readonly check: JiraCheckDto };

export interface MoveLoggedWorklogDeps {
  readonly credentials: Pick<JiraCredentials, "forUser" | "reportUnauthorized" | "reportIdentity">;
  readonly gateway: Pick<JiraGateway, "whoAmI" | "readWorklog" | "updateWorklogStarted">;
  readonly logged: Pick<LoggedWorklogRepository, "recordMoved">;
  readonly shortDays: Pick<ShortDayTracker, "invalidate">;
  readonly clock: Clock;
  readonly log: (line: string) => void;
  /** Đồng hồ đơn điệu (ms) cho trường `ms` của dòng log; mặc định `performance.now`. */
  readonly elapsedMs?: () => number;
}

/**
 * Chuyển ngày một worklog đã log trên Jira (204, `POST /worklogs/move`), chỉ worklog của chính người gọi: (1) kiểm thân; (2) mỗi người một
 * lần chuyển tại một lúc; (3) `whoAmI` như mọi lần ghi (096); (4) đọc worklog từ Jira: của người khác coi như không có, đang ở ngày khác ngày
 * người dùng thấy thì dừng, đã ở ngày đích thì xong; (5) một lần sửa, chỉ gửi `started`, không thử lại; (6) chỉ báo đã chuyển khi worklog Jira
 * trả về đúng ngày mới. Chưa rõ thì đọc lại đúng một lần. Signal của request không huỷ: đã sửa thì chạy tới cùng để biết kết quả.
 */
export class MoveLoggedWorklog {
  /** Người đang có lần chuyển chạy dở: hai tab chuyển cùng worklog sang hai ngày thì không lần nào báo đúng. */
  private readonly running = new Set<number>();

  constructor(private readonly deps: MoveLoggedWorklogDeps) {}

  async move(userId: number, command: MoveLoggedWorklogCommand): Promise<MoveLoggedWorklogResult> {
    const { worklogId, issueKey } = command;
    if (!isJiraWorklogId(worklogId) || !isJiraIssueKey(issueKey)) return { ok: false, error: "invalid_input" };
    const today = vnDateOf(this.deps.clock.now());
    const fromDate = parseVnDate(command.fromDate);
    const toDate = parseVnDate(command.toDate);
    if (fromDate === null || toDate === null || fromDate > today || toDate > today) return { ok: false, error: "invalid_date" };
    if (fromDate === toDate) return { ok: false, error: "invalid_input" };
    if (this.running.has(userId)) return { ok: false, error: "move_in_progress" };
    this.running.add(userId);
    try {
      return await this.run(userId, { worklogId, issueKey, fromDate, toDate });
    } finally {
      this.running.delete(userId);
    }
  }

  private async run(userId: number, target: Target): Promise<MoveLoggedWorklogResult> {
    const credential = this.deps.credentials.forUser(userId);
    if (!credential.ok) return { ok: false, error: credential.reason };
    const identity = await checkJiraIdentity(this.deps, credential, MOVE_WORKLOG_CALL_TIMEOUT_MS);
    if (!identity.ok) return identity.error === "identity_check_failed" ? { ok: false, error: "jira_check_failed", check: identity.check } : identity;

    const read = await this.readWorklog(credential, target);
    if (read.kind !== "ok") this.safeLog(jiraLine.worklogMoveRefused(userId, read));
    if (read.kind === "unauthorized") return { ok: false, error: "needs_reentry" };
    if (read.kind === "not_found") return { ok: false, error: "worklog_not_found" };
    if (read.kind !== "ok") return { ok: false, error: "jira_check_failed", check: jiraCheckOf(read) };
    const before = read.worklog;
    if (!isMyWorklog(before, { jiraKey: identity.identity.key, jiraName: identity.identity.name })) return { ok: false, error: "worklog_not_found" };
    const date = worklogDateOf(before);
    if (date === target.toDate) {
      this.settle(userId, target, before.startedAt);
      return { ok: true, outcome: { status: "moved", changed: false, warnings: [] } };
    }
    if (date !== target.fromDate) return { ok: false, error: "worklog_changed", date };
    if (read.restricted) return { ok: false, error: "worklog_restricted" };
    return this.write(credential, target, before);
  }

  private async write(credential: JiraCredential, target: Target, before: JiraWorklog): Promise<MoveLoggedWorklogResult> {
    const elapsed = this.deps.elapsedMs ?? (() => performance.now());
    const startedMs = elapsed();
    const update = await this.updateStarted(credential, target, movedStartedOf(before.startedAt, target.fromDate, target.toDate));
    const failure = update.kind === "updated" ? null : writeFailureOf(update);
    // Chắc chắn đã chuyển, hoặc chắc chắn chưa, thì không đọc lại; còn lại đọc lại một lần.
    let after = update.kind === "updated" ? update.worklog : null;
    let readBack: JiraWorklogEntryRead["kind"] | null = null;
    if (failure === null ? after !== null && worklogDateOf(after) !== target.toDate : failure.status === "uncertain") {
      const again = await this.readWorklog(credential, target);
      readBack = again.kind;
      after = again.kind === "ok" ? again.worklog : null;
    }
    if (failure?.stop === "unauthorized") this.rejectCredential(credential);

    const outcome = outcomeOf(before, after, target.toDate, failure);
    if (after !== null && outcome.status === "moved") this.settle(credential.userId, target, after.startedAt);
    if (outcome.status === "uncertain") this.deps.shortDays.invalidate(credential.userId);
    this.safeLog(jiraLine.worklogMove(credential.userId, outcome.status, update, readBack, outcome.status === "moved" ? outcome.warnings.length : 0, elapsed() - startedMs));
    return failure?.stop === "unauthorized" ? { ok: false, error: "needs_reentry" } : { ok: true, outcome };
  }

  /** Jira đã ở ngày mới: bản đếm ngày thiếu thành cũ; bản ghi đã log của tool (nếu có) theo ngày mới. Lỗi ở đây không đổi kết quả đã có trên Jira. */
  private settle(userId: number, target: Target, startedAt: string): void {
    this.deps.shortDays.invalidate(userId);
    try {
      this.deps.logged.recordMoved(userId, target.worklogId, target.toDate, movedStartedOf(startedAt, target.toDate, target.toDate));
    } catch {
      this.safeLog(jiraLine.worklogMoveNotRecorded(userId));
    }
  }

  private async readWorklog(credential: JiraCredential, target: Target): Promise<JiraWorklogEntryRead> {
    let read: JiraWorklogEntryRead;
    try {
      read = await this.deps.gateway.readWorklog(credential.baseUrl, credential.token, target.issueKey, target.worklogId, { timeoutMs: MOVE_WORKLOG_CALL_TIMEOUT_MS });
    } catch {
      return { kind: "unreachable", reason: "network" }; // message có thể chứa token/địa chỉ
    }
    if (read.kind === "unauthorized") this.rejectCredential(credential);
    return read;
  }

  private async updateStarted(credential: JiraCredential, target: Target, started: JiraWorklogStarted): Promise<JiraWorklogUpdate> {
    try {
      return await this.deps.gateway.updateWorklogStarted(credential.baseUrl, credential.token, target.issueKey, target.worklogId, started, { timeoutMs: MOVE_WORKLOG_CALL_TIMEOUT_MS });
    } catch {
      return { kind: "unreachable", reason: "network" }; // không rõ request đã tới Jira chưa → uncertain
    }
  }

  /** 401 → kết nối cần nhập lại. Lưu dấu đó lỗi thì thôi: không được che kết quả của lần sửa đã gửi (lần gọi sau Jira lại trả 401). */
  private rejectCredential(credential: JiraCredential): void {
    try {
      this.deps.credentials.reportUnauthorized(credential);
    } catch {
      // bỏ qua
    }
  }

  /** Lỗi in log không được che kết quả của lần sửa. */
  private safeLog(line: string): void {
    try {
      this.deps.log(line);
    } catch {
      // bỏ qua
    }
  }
}

interface Target {
  readonly worklogId: string;
  readonly issueKey: string;
  readonly fromDate: VnDate;
  readonly toDate: VnDate;
}

/** Kết luận từ worklog Jira đang có (`after`, `null` = không đọc được) và lỗi của lần sửa (`null` = Jira trả 2xx). */
function outcomeOf(before: JiraWorklog, after: JiraWorklog | null, toDate: VnDate, failure: ReturnType<typeof writeFailureOf> | null): MoveWorklogOutcome {
  if (after !== null && worklogDateOf(after) === toDate) return { status: "moved", changed: true, warnings: movedChecksOf(before, after) };
  if (failure?.status === "failed") return { status: "failed", error: failure.error };
  if (failure !== null) return { status: "uncertain", error: failure.error, jiraDate: after === null ? null : worklogDateOf(after) };
  // Jira trả 2xx nhưng worklog không ở ngày mới; đọc lại được thì chắc chắn chưa chuyển.
  return after === null ? { status: "uncertain", error: { kind: "not_applied" }, jiraDate: null } : { status: "failed", error: { kind: "not_applied" } };
}
