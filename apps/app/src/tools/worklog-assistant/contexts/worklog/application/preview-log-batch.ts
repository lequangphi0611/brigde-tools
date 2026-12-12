import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { JiraGateway, JiraIssueRead, JiraUnreachableReason } from "../../../shared/ports/jira-gateway.port.ts";
import { batchSummaryOf, type BatchSummary } from "../domain/log-batch.ts";
import { checkDraftLine, MAX_BATCH_LINES, MAX_PREVIEW_TICKETS, type IssueCheck, type LogBlock, type LogWarning } from "../domain/log-check.ts";
import { parseVnDate, vnDateOf, type VnDate } from "../domain/vn-date.ts";
import type { TicketSource } from "../domain/worklog-draft.ts";
import type { ActiveRuleSetReader } from "./active-rule-set-reader.port.ts";
import type { DraftRepository } from "./draft-repository.port.ts";
import type { JiraCredential, JiraCredentials } from "./jira-credentials.ts";
import { jiraLine } from "./jira-line.ts";

/** Số ngày tối đa của một lần xem trước hay một lô (096 D-9, D-13: "Log đi" mở 31 ngày tới hôm nay). */
export const MAX_BATCH_DAYS = 31;
/** Hạn tổng của việc đọc ticket lúc xem trước (096 D-9); mỗi lần đọc ≤ 10 giây. */
export const ISSUE_CHECK_TIMEOUT_MS = 30_000;
export const ISSUE_READ_TIMEOUT_MS = 10_000;

/** Một dòng nháp đã kiểm gửi trình duyệt (096 D-12 `LogLineCheckDto`). Không `aiOrigin`. */
export interface LogLineCheckDto {
  readonly entryId: number;
  readonly date: VnDate;
  readonly logTicket: string | null;
  readonly workRef: string | null;
  readonly durationMinutes: number | null;
  readonly description: string;
  readonly ticketSource: TicketSource | null;
  readonly issueSummary: string | null;
  readonly blocks: readonly LogBlock[];
  readonly warnings: readonly LogWarning[];
}

/** Response `GET /log-batch/preview` (096 D-12). */
export interface LogBatchPreviewDto {
  readonly today: VnDate;
  readonly days: BatchSummary["days"];
  readonly lines: readonly LogLineCheckDto[];
  readonly tickets: BatchSummary["tickets"];
  readonly loggableLines: number;
  readonly blockedLines: number;
  readonly maxLines: typeof MAX_BATCH_LINES;
}

/** Lỗi gọi Jira gửi trình duyệt (096 D-12 `check`): `redirect` không kèm mã (như 088–090). */
export type JiraCheckDto =
  | { readonly kind: "redirect" | "not_jira" | "forbidden" }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };

export type PreviewLogBatchResult =
  | { readonly ok: true; readonly preview: LogBatchPreviewDto }
  | { readonly ok: false; readonly error: "invalid_date" }
  | { readonly ok: false; readonly error: "jira_url_not_set" | "not_connected" | "needs_reentry" }
  | { readonly ok: false; readonly error: "too_many_tickets"; readonly max: number }
  | { readonly ok: false; readonly error: "jira_check_failed"; readonly check: JiraCheckDto };

export interface PreviewLogBatchDeps {
  readonly credentials: Pick<JiraCredentials, "forUser" | "reportUnauthorized">;
  readonly gateway: Pick<JiraGateway, "readIssue">;
  readonly drafts: Pick<DraftRepository, "versionsOf" | "entriesOfDates">;
  readonly rules: ActiveRuleSetReader;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly log: (line: string) => void;
  /** Đồng hồ đơn điệu (ms) cho trường `ms` của dòng log; mặc định `performance.now`. */
  readonly elapsedMs?: () => number;
}

/**
 * Ngày của một lần xem trước hay một lô (096 D-9): 1–31 ngày khác nhau, mỗi ngày đúng dạng và không sau hôm nay (giờ VN). Sai → `null`.
 * Trả theo thứ tự tăng dần.
 */
export function batchDatesOf(raw: readonly string[], today: VnDate): VnDate[] | null {
  if (raw.length === 0 || raw.length > MAX_BATCH_DAYS) return null;
  const dates: VnDate[] = [];
  for (const r of raw) {
    const d = parseVnDate(r);
    if (d === null || d > today) return null;
    dates.push(d);
  }
  if (new Set(dates).size !== dates.length) return null;
  return dates.sort();
}

/** Lỗi gọi Jira (không phải 404/403/401) → `check` gửi trình duyệt. */
export function jiraCheckOf(r: { readonly kind: string; readonly status?: number; readonly reason?: JiraUnreachableReason }): JiraCheckDto {
  if (r.kind === "http" && r.status !== undefined) return { kind: "http", status: r.status };
  if (r.kind === "unreachable" && r.reason !== undefined) return { kind: "unreachable", reason: r.reason };
  if (r.kind === "forbidden") return { kind: "forbidden" };
  if (r.kind === "redirect") return { kind: "redirect" };
  return { kind: "not_jira" };
}

/**
 * Xem trước một lô log (096 D-9 `PreviewLogBatch`, `GET /log-batch/preview`): (1) kiểm ngày; (2) PAT qua `JiraCredentials.forUser` (không
 * gọi Jira nếu chưa kết nối); (3) đọc nháp các ngày và bộ rule đang dùng, kiểm từng dòng bằng code; (4) ticket khác nhau của các dòng chưa bị
 * chặn: > 30 → `too_many_tickets`, còn lại `readIssue` tuần tự (hạn tổng 30 giây): 404/403 → mã chặn, 401 → `reportUnauthorized` +
 * `needs_reentry`, lỗi khác → `jira_check_failed` (không kết quả một phần); (5) trả dòng + tóm tắt. Không ghi gì, không gọi `whoAmI`. Một
 * dòng `[jira] ISSUE_CHECK` khi có đọc ticket.
 */
export class PreviewLogBatch {
  constructor(private readonly deps: PreviewLogBatchDeps) {}

  async preview(userId: number, rawDates: readonly string[], opts: { readonly signal?: AbortSignal } = {}): Promise<PreviewLogBatchResult> {
    const today = vnDateOf(this.deps.clock.now());
    const dates = batchDatesOf(rawDates, today);
    if (dates === null) return { ok: false, error: "invalid_date" };
    const credential = this.deps.credentials.forUser(userId);
    if (!credential.ok) return { ok: false, error: credential.reason };

    const ruleSet = this.deps.rules.current(userId);
    const { versions, entries } = this.deps.unitOfWork.run(() => ({ versions: this.deps.drafts.versionsOf(userId, dates), entries: this.deps.drafts.entriesOfDates(userId, dates) }));
    const codeChecks = entries.map((e) => checkDraftLine(e, { today, ruleSet }));
    const tickets = [...new Set(entries.flatMap((e, i) => (e.logTicket !== null && codeChecks[i]?.blocks.length === 0 ? [e.logTicket] : [])))];
    if (tickets.length > MAX_PREVIEW_TICKETS) return { ok: false, error: "too_many_tickets", max: MAX_PREVIEW_TICKETS };

    const read = await this.readTickets(credential, tickets, opts.signal);
    if (!read.ok) return read;

    const checks = entries.map((e) => checkDraftLine(e, { today, ruleSet, issueChecks: read.issueChecks }));
    const summary = batchSummaryOf({ versions, lines: entries.map((entry, i) => ({ entry, check: checks[i] ?? { blocks: [], warnings: [] } })), summaries: read.summaries });
    const lines = entries.map((e, i): LogLineCheckDto => ({
      entryId: e.id,
      date: e.date,
      logTicket: e.logTicket,
      workRef: e.workRef,
      durationMinutes: e.durationMinutes,
      description: e.description,
      ticketSource: e.ticketSource,
      issueSummary: e.logTicket === null ? null : (read.summaries.get(e.logTicket) ?? null),
      blocks: checks[i]?.blocks ?? [],
      warnings: checks[i]?.warnings ?? [],
    }));
    return {
      ok: true,
      preview: { today, days: summary.days, lines, tickets: summary.tickets, loggableLines: summary.loggableLines, blockedLines: summary.blockedLines, maxLines: MAX_BATCH_LINES },
    };
  }

  /** Đọc tuần tự từng ticket (một request đang chạy tại một thời điểm); dừng ở lỗi đầu tiên không phải 404/403. */
  private async readTickets(
    credential: JiraCredential,
    tickets: readonly string[],
    signal: AbortSignal | undefined,
  ): Promise<
    | { readonly ok: true; readonly issueChecks: Map<string, IssueCheck>; readonly summaries: Map<string, string | null> }
    | { readonly ok: false; readonly error: "needs_reentry" }
    | { readonly ok: false; readonly error: "jira_check_failed"; readonly check: JiraCheckDto }
  > {
    const issueChecks = new Map<string, IssueCheck>();
    const summaries = new Map<string, string | null>();
    if (tickets.length === 0) return { ok: true, issueChecks, summaries };
    const elapsed = this.deps.elapsedMs ?? (() => performance.now());
    const started = elapsed();
    const deadline = AbortSignal.timeout(ISSUE_CHECK_TIMEOUT_MS);
    const overall = signal ? AbortSignal.any([deadline, signal]) : deadline;
    let failure: JiraIssueRead | null = null;
    for (const ticket of tickets) {
      const r: JiraIssueRead = overall.aborted ? { kind: "unreachable", reason: "timeout" } : await this.readIssue(credential, ticket, overall);
      if (r.kind === "ok") summaries.set(ticket, r.summary);
      else if (r.kind === "not_found" || r.kind === "forbidden") issueChecks.set(ticket, r.kind);
      else {
        failure = r;
        break;
      }
    }
    if (failure?.kind === "unauthorized") this.deps.credentials.reportUnauthorized(credential); // trước dòng log và trước khi trả về
    this.deps.log(jiraLine.issueCheck(credential.userId, tickets.length, failure?.kind ?? "ok", elapsed() - started));
    if (failure === null) return { ok: true, issueChecks, summaries };
    if (failure.kind === "unauthorized") return { ok: false, error: "needs_reentry" };
    return { ok: false, error: "jira_check_failed", check: jiraCheckOf(failure) };
  }

  private async readIssue(credential: JiraCredential, ticket: string, signal: AbortSignal): Promise<JiraIssueRead> {
    try {
      return await this.deps.gateway.readIssue(credential.baseUrl, credential.token, ticket, { timeoutMs: ISSUE_READ_TIMEOUT_MS, signal });
    } catch {
      return { kind: "unreachable", reason: "network" }; // message có thể chứa token/địa chỉ: không đi tiếp
    }
  }
}
