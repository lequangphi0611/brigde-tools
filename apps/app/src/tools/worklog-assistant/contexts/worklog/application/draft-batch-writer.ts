import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { ErrorReporter } from "../../../../../shared/ports/error-reporter.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { JiraGateway, JiraIdentity, JiraWorklogWrite } from "../../../shared/ports/jira-gateway.port.ts";
import { editExampleOf } from "../domain/edit-example.ts";
import { jiraBrowseUrlOf } from "../domain/jira-issue-key.ts";
import { batchMetricsOf, verifyLogged, worklogRequestsOf, writeFailureOf, type LogBatchStop, type LoggedCheck, type LogLineError } from "../domain/log-batch.ts";
import type { VnDate } from "../domain/vn-date.ts";
import { firstProposalOf, type AiOrigin, type DraftEntry, type DraftRuleRow, type DraftRuleSet } from "../domain/worklog-draft.ts";
import type { DraftRepository } from "./draft-repository.port.ts";
import type { EditExampleRepository } from "./edit-example-repository.port.ts";
import type { JiraCredential, JiraCredentials } from "./jira-credentials.ts";
import type { LogBatchGate } from "./log-batch-gate.ts";
import { jiraLine } from "./jira-line.ts";
import type { LoggedWorklogRepository, LogTrigger } from "./logged-worklog-repository.port.ts";
import type { RuleSetVersionReader } from "./rule-set-version-reader.port.ts";
import type { ShortDayTracker } from "./short-day-tracker.ts";

/**
 * Hạn tổng một lô (096 D-8): không bắt đầu lần ghi mới khi còn ít hơn `LOG_BATCH_CALL_TIMEOUT_MS`; dòng chưa ghi là `not_attempted`,
 * `stopped: "deadline"`.
 */
export const LOG_BATCH_DEADLINE_MS = 120_000;
/** Thời gian chờ tối đa của `whoAmI` và của mỗi lần ghi (096 D-7). */
export const LOG_BATCH_CALL_TIMEOUT_MS = 10_000;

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

/** Dòng nháp không còn mã chặn nào: chắc chắn có ticket và giờ. */
export type LoggableEntry = DraftEntry & { readonly logTicket: string; readonly durationMinutes: number };

/** Một lô đã được bên gọi kiểm xong, sẵn sàng ghi. */
export interface DraftBatch {
  readonly trigger: LogTrigger;
  /** Lấy qua `JiraCredentials.forUser`; danh tính đã kiểm bằng `checkJiraIdentity` ngay trước đó. */
  readonly credential: JiraCredential;
  readonly identity: JiraIdentity;
  /** Theo thứ tự ghi. */
  readonly lines: readonly LoggableEntry[];
  /** Các ngày của lô và phiên bản nháp đã đọc sau khi vào cổng. */
  readonly dates: readonly VnDate[];
  readonly versions: ReadonlyMap<VnDate, number>;
  readonly ruleSet: DraftRuleSet | null;
  /** Phút bắt đầu theo dòng; `undefined` = tự xếp mà không biết worklog đã có (tab mở từ bản cũ). */
  readonly starts: ReadonlyMap<number, number> | undefined;
  /** Gọi trong transaction mở lô, trước mọi lần gửi. */
  readonly onStarted?: (batchId: number) => void;
}

export interface DraftBatchWriterDeps {
  readonly credentials: Pick<JiraCredentials, "reportUnauthorized">;
  readonly gateway: Pick<JiraGateway, "addWorklog">;
  readonly drafts: Pick<DraftRepository, "deleteEntry" | "setUncertain" | "setVersion">;
  readonly logged: Pick<LoggedWorklogRepository, "startBatch" | "setSending" | "recordLogged" | "finishBatch">;
  /** (099 D-5) Ví dụ sửa ghi cùng `UnitOfWork` với bản ghi đã log. */
  readonly examples: Pick<EditExampleRepository, "add">;
  /** (099 D-5) Bảng của phiên bản đề xuất đầu tiên, đọc trước vòng ghi Jira. */
  readonly ruleVersions: Pick<RuleSetVersionReader, "of">;
  readonly shortDays: Pick<ShortDayTracker, "invalidate">;
  /** 206: trong lúc lô chạy, người đọc nháp chỉ thấy phiên bản trước lô. Composition root luôn nối. */
  readonly gate?: Pick<LogBatchGate, "hideVersion">;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly log: (line: string) => void;
  /** Báo dòng Jira từ chối và dòng không lưu được (221): route vẫn trả 200. Jira không trả lời thì cổng Jira tự báo. */
  readonly errors?: ErrorReporter;
  /** Đồng hồ đơn điệu (ms) cho hạn tổng và trường `ms` của dòng log; mặc định `performance.now`. */
  readonly elapsedMs?: () => number;
}

/** Jira trả lời và từ chối chính dòng này hoặc token này. */
const REFUSED_LINE: ReadonlySet<LogLineError["kind"]> = new Set<LogLineError["kind"]>(["rejected", "forbidden", "not_found", "unauthorized"]);
const VERIFY_CODE = { check_day: "day", check_author: "author" } as const;

/**
 * Lõi ghi một lô dòng nháp lên Jira, **đường ghi worklog duy nhất** của tool (096 D-9 bước 6 tới 8; 206, ADR-0077 mục 5): log tay
 * (`LogDraftBatch`) và tự log (`RunAutoLog`) cùng gọi. Bên gọi phải đang giữ `LogBatchGate` của người đó và đã kiểm danh tính.
 * Mỗi dòng: lưu ý định ghi (dấu chưa rõ, tăng phiên bản ngày một lần mỗi ngày mỗi lô) → gửi → tạo được thì xoá dòng nháp + bản ghi đã log trong
 * một `UnitOfWork`; Jira chắc chắn chưa ghi thì bỏ dấu; không chắc thì dấu ở lại. Dừng theo `writeFailureOf` và hạn tổng 120 giây. Cuối lô: số đo,
 * một dòng `[worklog] LOG_BATCH`, `ShortDayTracker.invalidate` khi Jira có thể đã đổi.
 */
export class DraftBatchWriter {
  constructor(private readonly deps: DraftBatchWriterDeps) {}

  /**
   * (099 D-5) Bảng của phiên bản đề xuất đầu tiên của các dòng AI thuộc bộ đang dùng, đọc mỗi (bộ, phiên bản) một lần mỗi lô, trước vòng ghi
   * Jira (không đọc trong transaction). Khoá `"<bộ>:<phiên bản>"`; không đọc được → `null`. Đọc lỗi → bỏ (không ví dụ), không chặn lô.
   */
  private firstRulesOf(userId: number, selected: readonly LoggableEntry[], ruleSet: DraftRuleSet | null): ReadonlyMap<string, readonly DraftRuleRow[] | null> {
    const out = new Map<string, readonly DraftRuleRow[] | null>();
    if (ruleSet === null) return out;
    for (const entry of selected) {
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

  /**
   * Ghi tuần tự các dòng đã chọn rồi trả kết quả từng dòng. Không ném vì lỗi ghi: chỉ ném khi chưa mở được lô (chưa gửi gì).
   */
  async write(batch: DraftBatch): Promise<LogBatchResultDto> {
    const { credential, identity, lines: selected, versions, dates, ruleSet, starts } = batch;
    const { userId } = credential;
    const firstRules = this.firstRulesOf(userId, selected, ruleSet);
    const elapsed = this.deps.elapsedMs ?? (() => performance.now());
    const started = elapsed();
    const batchId = this.deps.unitOfWork.run(() => {
      const id = this.deps.logged.startBatch(userId, this.deps.clock.now().toISOString(), batch.trigger);
      batch.onStarted?.(id);
      return id;
    });
    const requests = worklogRequestsOf(selected.map((entry) => ({ date: entry.date, durationMinutes: entry.durationMinutes, description: entry.description })), starts === undefined ? undefined : selected.map((entry) => starts.get(entry.id)!));
    const results: LogLineResultDto[] = [];
    const newVersions = new Map(versions);
    const loggedLines: { readonly logTicket: string; readonly aiOrigin: AiOrigin | null }[] = [];
    let verifyWarnings = 0;
    let examples = 0;
    let stopped: LogBatchStop | null = null;

    for (const [i, entry] of selected.entries()) {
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
      // Ý định ghi lưu trước lần gửi (206 AC-9, AC-10): app tắt lúc đang gửi thì dòng còn mang dấu chưa rõ. Phiên bản ngày tăng cùng lúc (một lần mỗi
      // ngày mỗi lô), nên hộp xác nhận mở từ trước lần gửi này không gửi lại được dòng mà nó chưa biết là chưa rõ.
      const next = (versions.get(entry.date) ?? 0) + 1;
      // Bản đọc giữa lô mang phiên bản cũ, nên lưu theo nó sau lô luôn là `version_conflict` dù phiên bản chỉ tăng một lần.
      this.deps.gate?.hideVersion(userId, entry.date, versions.get(entry.date) ?? 0);
      try {
        const at = this.deps.clock.now().toISOString();
        this.deps.unitOfWork.run(() => {
          if (newVersions.get(entry.date) !== next) this.deps.drafts.setVersion(userId, entry.date, next, at);
          this.deps.drafts.setUncertain(userId, [entry.id], true);
          this.deps.logged.setSending(batchId, entry.id);
        });
      } catch {
        this.notSaved(userId);
        stopped = "storage"; // chưa gửi gì cho dòng này
        results.push({ ...base, status: "not_attempted" });
        continue;
      }
      newVersions.set(entry.date, next);
      const writeStarted = elapsed();
      const write = await this.addWorklog(credential, entry.logTicket, request, LOG_BATCH_CALL_TIMEOUT_MS);
      if (write.kind !== "created") {
        this.safeLog(jiraLine.worklogWrite(userId, write, elapsed() - writeStarted));
        const failure = writeFailureOf(write);
        if (failure.stop === "unauthorized") this.deps.credentials.reportUnauthorized(credential);
        if (REFUSED_LINE.has(failure.error.kind)) this.deps.errors?.report({ kind: "input", tool: "worklog-assistant", code: "worklog_refused", detail: failure.error.kind, userId });
        results.push({ ...base, status: failure.status, error: withoutEmptyMessages(failure.error) });
        stopped = failure.stop;
        if (failure.status === "failed" && !this.forgetIntent(userId, batchId, entry)) stopped ??= "storage";
        continue;
      }
      // Jira đã tạo: mọi bước sau (log, đọc lại, phiên bản, UnitOfWork) lỗi thì dòng ở lại nháp, không rõ trạng thái với người dùng (D-9) →
      // `uncertain` + `storage`, dừng lô; không để ngoại lệ thành 500.
      let logged: LogLineResultDto;
      let warnings: readonly LoggedCheck[];
      let exampleAdded = false;
      try {
        this.deps.log(jiraLine.worklogWrite(userId, write, elapsed() - writeStarted));
        const checks = verifyLogged(write.worklog, { date: entry.date, jiraKey: identity.key, jiraName: identity.name });
        warnings = checks;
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
          this.deps.logged.setSending(batchId, null);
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
        this.notSaved(userId);
        results.push({ ...base, status: "uncertain", error: { kind: "storage" } });
        stopped = "storage";
        continue;
      }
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
      `[worklog] LOG_BATCH user=${userId} lines=${counts.lines} logged=${counts.logged} failed=${counts.failed} uncertain=${counts.uncertain} skipped=${counts.notAttempted} stopped=${stopped ?? "-"} verify=${verifyWarnings} aiLines=${metrics.aiLines} keptTicket=${metrics.keptTicket} g2s=${metrics.g2Seconds ?? "-"} examples=${examples} ms=${Math.max(0, Math.round(elapsed() - started))} by=${batch.trigger}`,
    );
    // Dòng chưa rõ cũng có thể đã lên Jira (205): số đã đếm, đã nhớ trước đó đều thành cũ.
    if (counts.logged + counts.uncertain > 0) this.deps.shortDays.invalidate(userId);
    return { results, stopped, days: dates.map((date) => ({ date, version: newVersions.get(date) ?? 0 })) };
  }

  /** Jira chắc chắn chưa ghi dòng này: trả dấu chưa rõ về như trước lần gửi. `false` = không lưu được, dòng ở lại chưa rõ (thà thừa còn hơn ghi trùng). */
  private forgetIntent(userId: number, batchId: number, entry: LoggableEntry): boolean {
    try {
      this.deps.unitOfWork.run(() => {
        // Dòng vốn đã chưa rõ: lần gửi này không ghi, ticket cần kiểm vẫn là của lần trước.
        this.deps.drafts.setUncertain(userId, [entry.id], entry.uncertain, entry.uncertainTicket ?? null);
        this.deps.logged.setSending(batchId, null);
      });
      return true;
    } catch {
      this.notSaved(userId);
      return false;
    }
  }

  /** Người và chỗ: log tay lấy của request, tự log lấy của `RunAutoLogDeps.within`; mỗi nơi chỉ tính một lỗi như nhau một lần. */
  private notSaved(userId: number): void {
    this.deps.errors?.report({ kind: "system", tool: "worklog-assistant", code: "worklog_not_saved", userId });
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

/** `error.messages` rỗng thì bỏ khoá, để web khỏi phải phân biệt. */
export function withoutEmptyMessages(error: LogLineError): LogLineError {
  if (error.messages === undefined || error.messages.length > 0) return error;
  const { messages: _drop, ...rest } = error;
  return rest;
}
