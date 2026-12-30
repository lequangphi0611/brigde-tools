import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { ErrorReporter } from "../../../../../shared/ports/error-reporter.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { JiraGateway, JiraIdentity, JiraWhoAmI, JiraWorklogWrite } from "../../../shared/ports/jira-gateway.port.ts";
import { editExampleOf } from "../domain/edit-example.ts";
import { jiraBrowseUrlOf } from "../domain/jira-issue-key.ts";
import { batchMetricsOf, parseStartTime, verifyLogged, worklogRequestsOf, writeFailureOf, type LogBatchStop, type LoggedCheck, type LogLineError } from "../domain/log-batch.ts";
import { checkDraftLine, MAX_BATCH_LINES } from "../domain/log-check.ts";
import { vnDateOf, type VnDate } from "../domain/vn-date.ts";
import { firstProposalOf, type AiOrigin, type DraftEntry, type DraftRuleRow, type DraftRuleSet } from "../domain/worklog-draft.ts";
import type { ActiveRuleSetReader } from "./active-rule-set-reader.port.ts";
import type { DraftRepository } from "./draft-repository.port.ts";
import type { EditExampleRepository } from "./edit-example-repository.port.ts";
import type { JiraCredential, JiraCredentials } from "./jira-credentials.ts";
import { jiraLine } from "./jira-line.ts";
import type { LogBatchGate } from "./log-batch-gate.ts";
import type { LoggedWorklogRepository } from "./logged-worklog-repository.port.ts";
import type { RuleSetVersionReader } from "./rule-set-version-reader.port.ts";
import { jiraCheckOf, type JiraCheckDto } from "./jira-issue-check.ts";
import { batchDatesOf } from "./preview-log-batch.ts";
import type { ShortDayTracker } from "./short-day-tracker.ts";

/**
 * Hạn tổng một lô (096 D-8): không bắt đầu lần ghi mới khi còn ít hơn `LOG_BATCH_CALL_TIMEOUT_MS`; dòng chưa ghi là `not_attempted`,
 * `stopped: "deadline"`.
 */
export const LOG_BATCH_DEADLINE_MS = 120_000;
/** Thời gian chờ tối đa của `whoAmI` và của mỗi lần ghi (096 D-7). */
export const LOG_BATCH_CALL_TIMEOUT_MS = 10_000;

/** Thân `POST /log-batch` đã qua kiểm dạng ở HTTP (096 D-12). Kiểm nghiệp vụ ở đây. */
export interface LogDraftBatchCommand {
  readonly days: readonly { readonly date: string; readonly version: number }[];
  readonly entryIds: readonly number[];
  /** 192 AC-30: giờ bắt đầu (`HH:mm`) của từng dòng như hộp xác nhận đã hiện. Có thì phải đủ đúng các dòng của `entryIds`. */
  readonly starts?: readonly { readonly entryId: number; readonly startTime: string }[] | undefined;
}

/** Kết quả một dòng (096 D-12 `LogLineResultDto`). `worklogId`, `issueUrl`, `warnings` chỉ khi `logged`. */
export interface LogLineResultDto {
  readonly entryId: number;
  readonly date: VnDate;
  readonly logTicket: string;
  readonly status: "logged" | "failed" | "uncertain" | "not_attempted";
  readonly worklogId?: string;
  readonly issueUrl?: string;
  readonly warnings?: readonly LoggedCheck[];
  readonly error?: LogLineError;
}

/** Response `200` của `POST /log-batch` (096 D-12). */
export interface LogBatchResultDto {
  readonly results: readonly LogLineResultDto[];
  readonly stopped: LogBatchStop | null;
  readonly days: readonly { readonly date: VnDate; readonly version: number }[];
}

export type LogDraftBatchResult =
  | { readonly ok: true; readonly result: LogBatchResultDto }
  | { readonly ok: false; readonly error: "invalid_input" | "invalid_date" | "batch_in_progress" | "jira_url_not_set" | "not_connected" }
  | { readonly ok: false; readonly error: "too_many_lines"; readonly max: number }
  | { readonly ok: false; readonly error: "needs_reentry"; readonly reason?: "identity_changed" }
  | { readonly ok: false; readonly error: "draft_changed"; readonly dates: readonly VnDate[] }
  | { readonly ok: false; readonly error: "lines_blocked"; readonly entryIds: readonly number[] }
  | { readonly ok: false; readonly error: "identity_check_failed"; readonly check: JiraCheckDto };

export interface LogDraftBatchDeps {
  readonly credentials: Pick<JiraCredentials, "forUser" | "reportUnauthorized" | "reportIdentity">;
  readonly gateway: Pick<JiraGateway, "whoAmI" | "addWorklog">;
  readonly drafts: Pick<DraftRepository, "versionsOf" | "entriesOfDates" | "deleteEntry">;
  readonly logged: Pick<LoggedWorklogRepository, "startBatch" | "recordLogged" | "finishBatch">;
  readonly rules: ActiveRuleSetReader;
  /** (099 D-5) Ví dụ sửa ghi cùng `UnitOfWork` với bản ghi đã log. */
  readonly examples: Pick<EditExampleRepository, "add">;
  /** (099 D-5) Bảng của phiên bản đề xuất đầu tiên, đọc trước vòng ghi Jira. */
  readonly ruleVersions: Pick<RuleSetVersionReader, "of">;
  readonly gate: Pick<LogBatchGate, "tryEnter" | "leave">;
  readonly shortDays: Pick<ShortDayTracker, "invalidate">;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly log: (line: string) => void;
  /** Báo dòng Jira từ chối và dòng không lưu được (221): route vẫn trả 200. Jira không trả lời thì cổng Jira tự báo. */
  readonly errors?: ErrorReporter;
  /** Đồng hồ đơn điệu (ms) cho hạn tổng và trường `ms` của dòng log; mặc định `performance.now`. */
  readonly elapsedMs?: () => number;
}

/** Một dòng đã chọn để ghi, theo thứ tự ghi. */
interface Selected {
  readonly entry: DraftEntry & { readonly logTicket: string; readonly durationMinutes: number };
}

/** Giờ bắt đầu gửi kèm lô → phút theo dòng; không gửi → `undefined`; thiếu dòng, thừa dòng, trùng hay giờ sai → `null`. */
function startsOf(command: LogDraftBatchCommand): ReadonlyMap<number, number> | undefined | null {
  if (command.starts === undefined) return undefined;
  const out = new Map<number, number>();
  for (const s of command.starts) {
    const start = parseStartTime(s.startTime);
    if (start === null) return null;
    out.set(s.entryId, start);
  }
  return out.size === command.starts.length && out.size === command.entryIds.length && command.entryIds.every((id) => out.has(id)) ? out : null;
}

/** Jira trả lời và từ chối chính dòng này hoặc token này. */
const REFUSED_LINE: ReadonlySet<LogLineError["kind"]> = new Set<LogLineError["kind"]>(["rejected", "forbidden", "not_found", "unauthorized"]);
const VERIFY_CODE = { check_day: "day", check_author: "author" } as const;

/**
 * Log một lô dòng nháp lên Jira (096 D-9 `LogDraftBatch`, `POST /log-batch`): (1) kiểm thân; (2) cổng một lô mỗi người; (3) PAT qua
 * `JiraCredentials.forUser`; (4) phiên bản lệch → `draft_changed`, `entryId` lạ → `invalid_input`, dòng bị chặn (kiểm bằng code, không đọc
 * Jira) → `lines_blocked`; (5) `whoAmI` đúng một lần trước lần ghi đầu; (6) ghi tuần tự, mỗi dòng tạo được: xoá dòng nháp + tăng phiên bản
 * ngày (một lần mỗi ngày mỗi lô) + bản ghi đã log trong một `UnitOfWork`; dừng theo `writeFailureOf`, hạn tổng 120 giây; (7) nhả cổng (kể cả
 * ngoại lệ), số đo, một dòng `[worklog] LOG_BATCH`, `ShortDayTracker.invalidate` khi có dòng `logged`; (8) trả kết quả từng dòng. Signal của
 * request không huỷ lô (lô đã bắt đầu ghi thì chạy tới cùng).
 */
export class LogDraftBatch {
  constructor(private readonly deps: LogDraftBatchDeps) {}

  async log(userId: number, command: LogDraftBatchCommand): Promise<LogDraftBatchResult> {
    const today = vnDateOf(this.deps.clock.now());
    if (command.days.length === 0 || command.entryIds.length === 0) return { ok: false, error: "invalid_input" };
    if (command.days.some((d) => !Number.isSafeInteger(d.version) || d.version < 0)) return { ok: false, error: "invalid_input" };
    if (command.entryIds.some((id) => !Number.isSafeInteger(id) || id <= 0) || new Set(command.entryIds).size !== command.entryIds.length) return { ok: false, error: "invalid_input" };
    const starts = startsOf(command);
    if (starts === null) return { ok: false, error: "invalid_input" };
    const dates = batchDatesOf(command.days.map((d) => d.date), today);
    if (dates === null) return { ok: false, error: "invalid_date" };
    if (command.entryIds.length > MAX_BATCH_LINES) return { ok: false, error: "too_many_lines", max: MAX_BATCH_LINES };
    const sentVersions = new Map(command.days.map((d) => [d.date as VnDate, d.version] as const));

    if (!this.deps.gate.tryEnter(userId)) return { ok: false, error: "batch_in_progress" };
    try {
      return await this.run(userId, today, dates, sentVersions, command.entryIds, starts);
    } finally {
      this.deps.gate.leave(userId);
    }
  }

  private async run(userId: number, today: VnDate, dates: readonly VnDate[], sentVersions: ReadonlyMap<VnDate, number>, entryIds: readonly number[], starts: ReadonlyMap<number, number> | undefined): Promise<LogDraftBatchResult> {
    const credential = this.deps.credentials.forUser(userId);
    if (!credential.ok) return { ok: false, error: credential.reason };

    const ruleSet = this.deps.rules.current(userId);
    const { versions, entries } = this.deps.unitOfWork.run(() => ({ versions: this.deps.drafts.versionsOf(userId, dates), entries: this.deps.drafts.entriesOfDates(userId, dates) }));
    const changed = dates.filter((d) => (versions.get(d) ?? 0) !== sentVersions.get(d));
    if (changed.length > 0) return { ok: false, error: "draft_changed", dates: changed };
    const wanted = new Set(entryIds);
    const chosen = entries.filter((e) => wanted.has(e.id));
    if (chosen.length !== wanted.size) return { ok: false, error: "invalid_input" }; // không lộ dòng của người khác hay ngày khác
    const blocked = chosen.filter((e) => checkDraftLine(e, { today, ruleSet }).blocks.length > 0).map((e) => e.id);
    if (blocked.length > 0) return { ok: false, error: "lines_blocked", entryIds: blocked };
    // Dòng không bị chặn chắc chắn có ticket, giờ và description.
    const selected: Selected[] = chosen.map((entry) => ({ entry: entry as Selected["entry"] }));

    const firstRules = this.firstRulesOf(userId, selected, ruleSet);

    const identity = await this.checkIdentity(credential);
    if (!("key" in identity)) return identity;
    return { ok: true, result: await this.write(credential, identity, selected, versions, dates, ruleSet, firstRules, starts) };
  }

  /**
   * (099 D-5) Bảng của phiên bản đề xuất đầu tiên của các dòng AI thuộc bộ đang dùng, đọc mỗi (bộ, phiên bản) một lần mỗi lô, trước vòng ghi
   * Jira (không đọc trong transaction). Khoá `"<bộ>:<phiên bản>"`; không đọc được → `null`. Đọc lỗi → bỏ (không ví dụ), không chặn lô.
   */
  private firstRulesOf(userId: number, selected: readonly Selected[], ruleSet: DraftRuleSet | null): ReadonlyMap<string, readonly DraftRuleRow[] | null> {
    const out = new Map<string, readonly DraftRuleRow[] | null>();
    if (ruleSet === null) return out;
    for (const { entry } of selected) {
      if (entry.aiOrigin === null) continue;
      const first = firstProposalOf(entry.aiOrigin);
      if (first.ruleSetId !== ruleSet.ruleSetId || first.ruleVersion === null) continue;
      const key = `${first.ruleSetId}:${first.ruleVersion}`;
      if (out.has(key)) continue;
      let rows: readonly DraftRuleRow[] | null;
      try {
        rows = this.deps.ruleVersions.of(userId, first.ruleSetId, first.ruleVersion)?.rows ?? null;
      } catch {
        rows = null;
      }
      out.set(key, rows);
    }
    return out;
  }

  /** Bước 5: `whoAmI` đúng một lần; không ghi gì khi lỗi. */
  private async checkIdentity(credential: JiraCredential): Promise<JiraIdentity | Extract<LogDraftBatchResult, { readonly error: "needs_reentry" | "identity_check_failed" }>> {
    let who: JiraWhoAmI;
    try {
      who = await this.deps.gateway.whoAmI(credential.baseUrl, credential.token, { timeoutMs: LOG_BATCH_CALL_TIMEOUT_MS });
    } catch {
      who = { kind: "unreachable", reason: "network" }; // message có thể chứa token/địa chỉ
    }
    if (who.kind === "ok") {
      if (this.deps.credentials.reportIdentity(credential, who.identity) === "changed") return { ok: false, error: "needs_reentry", reason: "identity_changed" };
      return who.identity;
    }
    if (who.kind === "unauthorized") {
      this.deps.credentials.reportUnauthorized(credential);
      return { ok: false, error: "needs_reentry" };
    }
    return { ok: false, error: "identity_check_failed", check: jiraCheckOf(who) };
  }

  /** Bước 6–8. */
  private async write(
    credential: JiraCredential,
    identity: JiraIdentity,
    selected: readonly Selected[],
    versions: ReadonlyMap<VnDate, number>,
    dates: readonly VnDate[],
    ruleSet: DraftRuleSet | null,
    firstRules: ReadonlyMap<string, readonly DraftRuleRow[] | null>,
    starts: ReadonlyMap<number, number> | undefined,
  ): Promise<LogBatchResultDto> {
    const { userId } = credential;
    const elapsed = this.deps.elapsedMs ?? (() => performance.now());
    const started = elapsed();
    const batchId = this.deps.unitOfWork.run(() => this.deps.logged.startBatch(userId, this.deps.clock.now().toISOString()));
    const requests = worklogRequestsOf(selected.map(({ entry }) => ({ date: entry.date, durationMinutes: entry.durationMinutes, description: entry.description })), starts === undefined ? undefined : selected.map(({ entry }) => starts.get(entry.id)!));
    const results: LogLineResultDto[] = [];
    const newVersions = new Map(versions);
    const loggedLines: { readonly logTicket: string; readonly aiOrigin: AiOrigin | null }[] = [];
    let verifyWarnings = 0;
    let examples = 0;
    let stopped: LogBatchStop | null = null;

    for (const [i, { entry }] of selected.entries()) {
      const base = { entryId: entry.id, date: entry.date, logTicket: entry.logTicket };
      const request = requests[i];
      if (stopped !== null || request === undefined) {
        results.push({ ...base, status: "not_attempted" });
        continue;
      }
      // Không gửi lần ghi nếu không còn đủ một timeout trọn vẹn: timeout rút ngắn sau khi Jira đã nhận sẽ biến dòng chắc thành
      // `uncertain` (và có thể bị log lại thành trùng). Dừng sạch: dòng này và các dòng sau `not_attempted`.
      if (LOG_BATCH_DEADLINE_MS - (elapsed() - started) < LOG_BATCH_CALL_TIMEOUT_MS) {
        stopped = "deadline";
        results.push({ ...base, status: "not_attempted" });
        continue;
      }
      const writeStarted = elapsed();
      const write = await this.addWorklog(credential, entry.logTicket, request, LOG_BATCH_CALL_TIMEOUT_MS);
      if (write.kind !== "created") {
        this.safeLog(jiraLine.worklogWrite(userId, write, elapsed() - writeStarted));
        const failure = writeFailureOf(write);
        if (failure.stop === "unauthorized") this.deps.credentials.reportUnauthorized(credential);
        if (REFUSED_LINE.has(failure.error.kind)) this.deps.errors?.report({ kind: "input", tool: "worklog-assistant", code: "worklog_refused", detail: failure.error.kind, userId });
        results.push({ ...base, status: failure.status, error: withoutEmptyMessages(failure.error) });
        stopped = failure.stop;
        continue;
      }
      // Jira đã tạo: mọi bước sau (log, đọc lại, phiên bản, UnitOfWork) lỗi thì dòng ở lại nháp, không rõ trạng thái với người dùng (D-9) →
      // `uncertain` + `storage`, dừng lô; không để ngoại lệ thành 500.
      let logged: LogLineResultDto;
      let version: number;
      let warnings: readonly LoggedCheck[];
      let exampleAdded = false;
      try {
        this.deps.log(jiraLine.worklogWrite(userId, write, elapsed() - writeStarted));
        const checks = verifyLogged(write.worklog, { date: entry.date, jiraKey: identity.key, jiraName: identity.name });
        const next = (versions.get(entry.date) ?? 0) + 1; // tăng một lần mỗi ngày mỗi lô
        warnings = checks;
        version = next;
        const at = this.deps.clock.now().toISOString();
        const first = entry.aiOrigin === null ? null : firstProposalOf(entry.aiOrigin);
        const example = editExampleOf(entry, first === null ? null : (firstRules.get(`${first.ruleSetId}:${first.ruleVersion}`) ?? null), ruleSet, at);
        this.deps.unitOfWork.run(() => {
          // Dòng đã biến mất giữa chừng (không thể khi cổng đang giữ): coi như lưu lỗi, rollback cả UnitOfWork.
          if (!this.deps.drafts.deleteEntry(userId, entry.id, next, at)) throw new Error("draft entry missing");
          const loggedEntryId = this.deps.logged.recordLogged({
            ownerUserId: userId,
            batchId,
            draftEntryId: entry.id,
            date: entry.date,
            issueKey: entry.logTicket,
            jiraWorklogId: write.worklog.id,
            started: request.started,
            timeSpentSeconds: request.timeSpentSeconds,
            comment: request.comment,
            workRef: entry.workRef,
            ticketSource: entry.ticketSource,
            ruleSetId: ruleSet?.ruleSetId ?? null,
            ruleVersion: ruleSet?.version ?? null,
            aiOrigin: entry.aiOrigin,
            verify: checks.map((w) => VERIFY_CODE[w]),
            loggedAt: at,
          });
          // 099 D-5: ví dụ sửa cùng transaction; lỗi → rollback cả dòng (không ví dụ mồ côi, không mất bản ghi đã log).
          if (example !== null) {
            this.deps.examples.add(userId, example, loggedEntryId);
            exampleAdded = true;
          }
        });
        logged = {
          ...base,
          status: "logged",
          worklogId: write.worklog.id,
          issueUrl: jiraBrowseUrlOf(credential.baseUrl, entry.logTicket),
          ...(checks.length > 0 ? { warnings: checks } : {}),
        };
      } catch {
        this.deps.errors?.report({ kind: "system", tool: "worklog-assistant", code: "worklog_not_saved", userId });
        results.push({ ...base, status: "uncertain", error: { kind: "storage" } });
        stopped = "storage";
        continue;
      }
      newVersions.set(entry.date, version);
      if (exampleAdded) examples += 1;
      loggedLines.push({ logTicket: entry.logTicket, aiOrigin: entry.aiOrigin });
      if (warnings.length > 0) verifyWarnings += 1;
      results.push(logged);
    }

    const finishedAt = this.deps.clock.now().toISOString();
    const metrics = batchMetricsOf(loggedLines, finishedAt);
    const count = (status: LogLineResultDto["status"]) => results.filter((r) => r.status === status).length;
    const counts = {
      finishedAt,
      lines: results.length,
      logged: count("logged"),
      failed: count("failed"),
      uncertain: count("uncertain"),
      notAttempted: count("not_attempted"),
      stopped,
      verifyWarnings,
      ...metrics,
    };
    try {
      this.deps.unitOfWork.run(() => this.deps.logged.finishBatch(batchId, counts));
    } catch {
      // Số đo chỉ là phụ: kết quả ghi Jira vẫn phải về tới người dùng.
    }
    this.deps.log(
      `[worklog] LOG_BATCH user=${userId} lines=${counts.lines} logged=${counts.logged} failed=${counts.failed} uncertain=${counts.uncertain} skipped=${counts.notAttempted} stopped=${stopped ?? "-"} verify=${verifyWarnings} aiLines=${metrics.aiLines} keptTicket=${metrics.keptTicket} g2s=${metrics.g2Seconds ?? "-"} examples=${examples} ms=${Math.max(0, Math.round(elapsed() - started))}`,
    );
    if (counts.logged > 0) this.deps.shortDays.invalidate(userId);
    return { results, stopped, days: dates.map((date) => ({ date, version: newVersions.get(date) ?? 0 })) };
  }

  /** Log phụ của lần ghi không tạo được: lỗi in log không được che kết quả dòng. */
  private safeLog(line: string): void {
    try {
      this.deps.log(line);
    } catch {
      // bỏ qua
    }
  }

  private async addWorklog(credential: JiraCredential, key: string, request: Parameters<JiraGateway["addWorklog"]>[3], timeoutMs: number): Promise<JiraWorklogWrite> {
    try {
      return await this.deps.gateway.addWorklog(credential.baseUrl, credential.token, key, request, { timeoutMs });
    } catch {
      return { kind: "unreachable", reason: "network" }; // không rõ request đã tới Jira chưa → uncertain
    }
  }
}

function withoutEmptyMessages(error: LogLineError): LogLineError {
  if (error.messages === undefined || error.messages.length > 0) return error;
  const { messages: _drop, ...rest } = error;
  return rest;
}
