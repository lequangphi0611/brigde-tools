import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { JiraGateway, JiraIssueRead } from "../../../shared/ports/jira-gateway.port.ts";
import { duplicatesOf, isSameTicketAndDay, withDuplicateWarning, type PossibleDuplicate } from "../domain/duplicate-check.ts";
import { batchSummaryOf, busySlotOf, placeStarts, startTimeOf, type BatchSummary, type BusySlot } from "../domain/log-batch.ts";
import { checkDraftLine, MAX_BATCH_LINES, MAX_PREVIEW_TICKETS, type IssueCheck, type LogBlock, type LogWarning } from "../domain/log-check.ts";
import { parseVnDate, vnDateOf, type VnDate } from "../domain/vn-date.ts";
import type { DraftEntry, TicketSource } from "../domain/worklog-draft.ts";
import type { ActiveRuleSetReader } from "./active-rule-set-reader.port.ts";
import type { DraftRepository } from "./draft-repository.port.ts";
import { ISSUE_CHECK_TIMEOUT_MS, ISSUE_READ_TIMEOUT_MS, jiraCheckOf, type JiraCheckDto } from "./jira-issue-check.ts";
import type { JiraCredential, JiraCredentials } from "./jira-credentials.ts";
import { jiraLine } from "./jira-line.ts";
import type { LogBatchGate } from "./log-batch-gate.ts";
import type { LoggedWorklogRepository } from "./logged-worklog-repository.port.ts";
import type { ReadMyWorklogs } from "./read-my-worklogs.ts";

/** Số ngày tối đa của một lần xem trước hay một lô (096 D-9, D-13: "Log đi" mở 31 ngày tới hôm nay). */
export const MAX_BATCH_DAYS = 31;

/** Một worklog đã có mà dòng có thể trùng (097 D-4 `DuplicateDto`): không comment, không tác giả, không địa chỉ Jira. */
export type DuplicateDto = PossibleDuplicate;

/** Một dòng nháp đã kiểm gửi trình duyệt (096 D-12 `LogLineCheckDto`; 097 thêm `duplicates`, cảnh báo `possible_duplicate`). Không `aiOrigin`. */
export interface LogLineCheckDto {
  readonly entryId: number;
  readonly date: VnDate;
  readonly logTicket: string | null;
  readonly workRef: string | null;
  readonly durationMinutes: number | null;
  readonly description: string;
  readonly ticketSource: TicketSource | null;
  readonly issueSummary: string | null;
  /** 192 AC-30: giờ bắt đầu app sẽ ghi, `HH:mm` giờ VN; dòng bị chặn → `null`. Trình duyệt gửi lại lúc xác nhận. */
  readonly startTime: string | null;
  readonly blocks: readonly LogBlock[];
  readonly warnings: readonly LogWarning[];
  /** Luôn có; tối đa 3 mục (097 D-1). */
  readonly duplicates: readonly DuplicateDto[];
  /** (203) Chỉ có khi ngày của dòng do tool tự để (ngày đoán); không phải cảnh báo, không chặn. */
  readonly dateGuessed?: true;
  /** (205) Chỉ có khi người dùng đang giữ lại dòng: chỉ chặn tự log, log tay vẫn ghi. */
  readonly held?: true;
  /** (206) Chỉ có khi lần log trước chưa rõ đã ghi lên Jira chưa: người dùng nên mở Jira kiểm trước. Không chặn. */
  readonly uncertain?: true;
  /** (206) Ticket đã gửi của dòng chưa rõ, để câu nhắc nêu đúng ticket cần kiểm. */
  readonly uncertainTicket?: string;
}

/** Kết quả kiểm log trùng (097 D-2): `unavailable` khi không đọc được worklog đã có (không chặn). */
export type DuplicateCheck = "checked" | "unavailable";

/** Response `GET /log-batch/preview` (096 D-12; 097 thêm `duplicateCheck`). */
export interface LogBatchPreviewDto {
  readonly today: VnDate;
  readonly days: BatchSummary["days"];
  readonly lines: readonly LogLineCheckDto[];
  readonly tickets: BatchSummary["tickets"];
  readonly loggableLines: number;
  readonly blockedLines: number;
  readonly maxLines: typeof MAX_BATCH_LINES;
  readonly duplicateCheck: DuplicateCheck;
}

export type PreviewLogBatchResult =
  | { readonly ok: true; readonly preview: LogBatchPreviewDto }
  | { readonly ok: false; readonly error: "invalid_date" }
  | { readonly ok: false; readonly error: "jira_url_not_set" | "not_connected" | "needs_reentry" }
  | { readonly ok: false; readonly error: "too_many_tickets"; readonly max: number }
  | { readonly ok: false; readonly error: "jira_check_failed"; readonly check: JiraCheckDto };

export interface PreviewLogBatchDeps {
  readonly credentials: Pick<JiraCredentials, "forUser" | "reportUnauthorized">;
  readonly gateway: Pick<JiraGateway, "readIssue">;
  /** 097 D-2: worklog đã có của chính người dùng, chỉ qua `ReadMyWorklogs.range` (L17). */
  readonly myWorklogs: Pick<ReadMyWorklogs, "range">;
  /** 097 D-3: comment tool đã gửi, chỉ để so description. */
  readonly logged: Pick<LoggedWorklogRepository, "commentsOf">;
  readonly drafts: Pick<DraftRepository, "versionsOf" | "entriesOfDates">;
  /** 206: lô đang chạy thì trả phiên bản trước lô, `POST` theo nó là `draft_changed`. */
  readonly gate?: Pick<LogBatchGate, "publishedVersion">;
  readonly rules: ActiveRuleSetReader;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly log: (line: string) => void;
  /** Đồng hồ đơn điệu (ms) cho trường `ms` của dòng log; mặc định `performance.now`. */
  readonly elapsedMs?: () => number;
}

const startTimeOrNull = (start: number | undefined): string | null => (start === undefined ? null : startTimeOf(start));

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

/**
 * Xem trước một lô log (096 D-9 `PreviewLogBatch`, `GET /log-batch/preview`): (1) kiểm ngày; (2) PAT qua `JiraCredentials.forUser` (không
 * gọi Jira nếu chưa kết nối); (3) đọc nháp các ngày và bộ rule đang dùng, kiểm từng dòng bằng code; (4) ticket khác nhau của các dòng chưa bị
 * chặn (rồi của dòng đã bị chặn, 192 AC-31): > 30 → `too_many_tickets`, còn lại `readIssue` tuần tự (hạn tổng 30 giây): 404/403 → mã chặn, 401 → `reportUnauthorized` +
 * `needs_reentry`, lỗi khác → `jira_check_failed` (không kết quả một phần); (5) 097 D-2: đọc worklog đã có qua `ReadMyWorklogs.range` trên
 * khoảng ngày của các dòng có ticket, cảnh báo `possible_duplicate` (không chặn); 401 → `needs_reentry`, lỗi khác → `duplicateCheck =
 * unavailable`; (6) trả dòng + tóm tắt. Không ghi gì, không gọi `whoAmI`. Một dòng `[jira] ISSUE_CHECK` khi có đọc ticket (và một
 * `[jira] WORKLOG_READ` của `range` khi có đọc worklog).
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
    const { versions, entries } = this.deps.unitOfWork.run(() => ({ versions: this.publishedVersionsOf(userId, dates), entries: this.deps.drafts.entriesOfDates(userId, dates) }));
    const codeChecks = entries.map((e) => checkDraftLine(e, { today, ruleSet }));
    const ticketsOf = (blocked: boolean) => entries.flatMap((e, i) => (e.logTicket !== null && (codeChecks[i]?.blocks.length ?? 0) > 0 === blocked ? [e.logTicket] : []));
    const required = [...new Set(ticketsOf(false))];
    if (required.length > MAX_PREVIEW_TICKETS) return { ok: false, error: "too_many_tickets", max: MAX_PREVIEW_TICKETS };
    // 192 AC-31: dòng đã bị chặn cũng kiểm ticket để báo hết lý do một lần, trong phần còn lại của trần.
    const extra = [...new Set(ticketsOf(true))].filter((t) => !required.includes(t)).slice(0, MAX_PREVIEW_TICKETS - required.length);

    const read = await this.readTickets(credential, required, extra, opts.signal);
    if (!read.ok) return read;

    const dup = await this.checkDuplicates(userId, entries, opts.signal);
    if (dup.kind === "needs_reentry") return { ok: false, error: "needs_reentry" };

    const checks = entries.map((e) => checkDraftLine(e, { today, ruleSet, issueChecks: read.issueChecks }));
    const loggable = entries.flatMap((e, i) => (checks[i]?.blocks.length === 0 && e.durationMinutes !== null ? [{ id: e.id, date: e.date, durationMinutes: e.durationMinutes }] : []));
    const placed = placeStarts(loggable, dup.busy);
    const startOf = new Map(loggable.map((l, i) => [l.id, placed[i]] as const));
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
      startTime: startTimeOrNull(startOf.get(e.id)?.start),
      blocks: checks[i]?.blocks ?? [],
      warnings: [...withDuplicateWarning(checks[i]?.warnings ?? [], dup.byEntry.get(e.id) ?? []), ...(startOf.get(e.id)?.overlaps === true ? (["time_overlap"] as const) : [])],
      duplicates: dup.byEntry.get(e.id) ?? [],
      ...(e.dateGuessed ? { dateGuessed: true as const } : {}),
      ...(e.held ? { held: true as const } : {}),
      ...(e.uncertain ? { uncertain: true as const, ...(e.uncertainTicket ? { uncertainTicket: e.uncertainTicket } : {}) } : {}),
    }));
    return {
      ok: true,
      preview: { today, days: summary.days, lines, tickets: summary.tickets, loggableLines: summary.loggableLines, blockedLines: summary.blockedLines, maxLines: MAX_BATCH_LINES, duplicateCheck: dup.kind },
    };
  }

  private publishedVersionsOf(userId: number, dates: readonly VnDate[]): ReadonlyMap<VnDate, number> {
    const real = this.deps.drafts.versionsOf(userId, dates);
    return new Map(dates.map((d) => [d, this.deps.gate?.publishedVersion(userId, d, real.get(d) ?? 0) ?? real.get(d) ?? 0]));
  }

  /**
   * 097 D-2: worklog đã có của chính người dùng trên khoảng ngày nhỏ nhất..lớn nhất của các dòng có ticket (không dòng nào → không đọc,
   * `checked`). `range` 401 (đã `reportUnauthorized` bên trong) → `needs_reentry`; mọi lỗi khác hay ngoại lệ → `unavailable`, không cảnh báo.
   * `commentsOf` chỉ với id của worklog cùng ticket + ngày với ít nhất một dòng.
   */
  private async checkDuplicates(
    userId: number,
    entries: readonly DraftEntry[],
    signal: AbortSignal | undefined,
  ): Promise<{ readonly kind: DuplicateCheck; readonly byEntry: ReadonlyMap<number, readonly PossibleDuplicate[]>; readonly busy: readonly BusySlot[] } | { readonly kind: "needs_reentry" }> {
    const ticketed = entries.filter((e) => e.logTicket !== null);
    if (ticketed.length === 0) return { kind: "checked", byEntry: new Map(), busy: [] };
    const dates = ticketed.map((e) => e.date).sort();
    const from = dates[0]!;
    const to = dates[dates.length - 1]!;
    // Chỉ bọc phần đọc (Jira, SQLite): lỗi đọc → `unavailable`, không làm hỏng hộp (message có thể chứa địa chỉ: không đi tiếp).
    // Lỗi lập trình trong luật trùng (`duplicatesOf`) phải nổi lên, không âm thầm thành "không kiểm được".
    let read: Awaited<ReturnType<typeof this.deps.myWorklogs.range>>;
    try {
      read = await this.deps.myWorklogs.range(userId, from, to, signal ? { signal } : {});
    } catch {
      return { kind: "unavailable", byEntry: new Map(), busy: [] };
    }
    if (!read.ok) {
      if (read.error === "jira_read_failed" && read.read.kind === "unauthorized") return { kind: "needs_reentry" };
      return { kind: "unavailable", byEntry: new Map(), busy: [] };
    }
    const worklogs = read.days.flatMap((d) => d.worklogs);
    const ids = worklogs.filter((w) => ticketed.some((e) => isSameTicketAndDay(e, w))).map((w) => w.id);
    let comments: ReadonlyMap<string, string>;
    try {
      comments = ids.length === 0 ? new Map<string, string>() : this.deps.logged.commentsOf(userId, ids);
    } catch {
      return { kind: "unavailable", byEntry: new Map(), busy: [] };
    }
    return { kind: "checked", byEntry: new Map(ticketed.map((e) => [e.id, duplicatesOf(e, worklogs, comments)])), busy: worklogs.map(busySlotOf) };
  }

  /**
   * Đọc tuần tự từng ticket (một request đang chạy tại một thời điểm); dừng ở lỗi đầu tiên không phải 404/403. `extra` là ticket của dòng đã bị
   * chặn: lỗi khác 401 ở đó chỉ bỏ phần còn lại, không làm hỏng lần xem trước.
   */
  private async readTickets(
    credential: JiraCredential,
    required: readonly string[],
    extra: readonly string[],
    signal: AbortSignal | undefined,
  ): Promise<
    | { readonly ok: true; readonly issueChecks: Map<string, IssueCheck>; readonly summaries: Map<string, string | null> }
    | { readonly ok: false; readonly error: "needs_reentry" }
    | { readonly ok: false; readonly error: "jira_check_failed"; readonly check: JiraCheckDto }
  > {
    const issueChecks = new Map<string, IssueCheck>();
    const summaries = new Map<string, string | null>();
    const tickets = [...required, ...extra];
    if (tickets.length === 0) return { ok: true, issueChecks, summaries };
    const elapsed = this.deps.elapsedMs ?? (() => performance.now());
    const started = elapsed();
    const deadline = AbortSignal.timeout(ISSUE_CHECK_TIMEOUT_MS);
    const overall = signal ? AbortSignal.any([deadline, signal]) : deadline;
    let failure: JiraIssueRead | null = null;
    for (const [i, ticket] of tickets.entries()) {
      const r: JiraIssueRead = overall.aborted ? { kind: "unreachable", reason: "timeout" } : await this.readIssue(credential, ticket, overall);
      if (r.kind === "ok") summaries.set(ticket, r.summary);
      else if (r.kind === "not_found" || r.kind === "forbidden") issueChecks.set(ticket, r.kind);
      else {
        if (i < required.length || r.kind === "unauthorized") failure = r;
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
