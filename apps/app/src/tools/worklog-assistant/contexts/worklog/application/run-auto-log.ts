import type { ChangeSignals } from "../../../../../shared/ports/change-signals.port.ts";
import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { ErrorReporter } from "../../../../../shared/ports/error-reporter.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { JiraGateway } from "../../../shared/ports/jira-gateway.port.ts";
import { autoLogDayPlanOf, autoLogLinesOf, isCleanLine, type AutoLogJiraFacts, type AutoLogLine } from "../domain/auto-log-plan.ts";
import { isAutoLogLate, isAutoLogMissed, isDraftBusy, nextAutoLogRetryOf, writtenOutcomeOf } from "../domain/auto-log-run.ts";
import { autoLogAtOf, type AutoLogSchedule } from "../domain/auto-log-schedule.ts";
import { isSameTicketAndDay, type ExistingWorklog } from "../domain/duplicate-check.ts";
import { vnDateOf, type VnDate } from "../domain/vn-date.ts";
import { isWorkday } from "../domain/worklog-calendar.ts";
import type { DraftEntry, DraftRuleSet } from "../domain/worklog-draft.ts";
import type { ActiveRuleSetReader } from "./active-rule-set-reader.port.ts";
import type { AutoLogAccountDirectory } from "./auto-log-account-directory.port.ts";
import type { AutoLogClaims } from "./auto-log-claims.ts";
import type { AutoLogFailure, AutoLogRun, AutoLogRunRepository, AutoLogRunResult } from "./auto-log-run-repository.port.ts";
import type { AutoLogScheduleRepository } from "./auto-log-schedule-repository.port.ts";
import type { DayOffRepository } from "./day-off-repository.port.ts";
import { allDaysOff } from "./days-off.ts";
import { LOG_BATCH_CALL_TIMEOUT_MS, type DraftBatchWriter, type LogBatchResultDto, type LoggableEntry } from "./draft-batch-writer.ts";
import type { DraftRepository } from "./draft-repository.port.ts";
import type { JiraCredential, JiraCredentials } from "./jira-credentials.ts";
import { checkJiraIdentity } from "./jira-identity-check.ts";
import type { LogBatchGate } from "./log-batch-gate.ts";
import type { LoggedWorklogRepository } from "./logged-worklog-repository.port.ts";
import type { ReadMyWorklogs } from "./read-my-worklogs.ts";
import type { ReadTicketTitles } from "./read-ticket-titles.ts";
import type { SendChatMessage } from "./send-chat-message.ts";
import { WORKLOG_REMINDER_TOPIC } from "./short-day-tracker.ts";

export interface RunAutoLogDeps {
  readonly schedules: Pick<AutoLogScheduleRepository, "of" | "enabledUserIds">;
  readonly runs: AutoLogRunRepository;
  readonly claims: Pick<AutoLogClaims, "claim">;
  readonly accounts: AutoLogAccountDirectory;
  readonly dayOffs: Pick<DayOffRepository, "listBetween">;
  readonly credentials: Pick<JiraCredentials, "forUser" | "reportUnauthorized" | "reportIdentity">;
  readonly gateway: Pick<JiraGateway, "whoAmI">;
  /** Luôn đọc Jira mới, không dùng kết quả đã nhớ của phần nhìn trước (ADR-0077 mục 6). */
  readonly myWorklogs: Pick<ReadMyWorklogs, "day">;
  readonly ticketTitles: Pick<ReadTicketTitles, "read">;
  readonly drafts: Pick<DraftRepository, "versionsOf" | "entriesOfDates" | "savedAtOf" | "countOf">;
  readonly rules: ActiveRuleSetReader;
  readonly logged: Pick<LoggedWorklogRepository, "commentsOf" | "progressOf">;
  readonly gate: Pick<LogBatchGate, "tryEnter" | "leave">;
  /** Lượt chat của người đó đang chờ AI: nháp sắp đổi. */
  readonly chat: Pick<SendChatMessage, "isBusy">;
  readonly writer: Pick<DraftBatchWriter, "write">;
  readonly signals: ChangeSignals;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly log: (line: string) => void;
  /** Báo lỗi bất ngờ (221). */
  readonly errors?: ErrorReporter;
  /** Chạy một ngày của một người trong chỗ báo lỗi riêng (221): Jira hỏng hay dòng bị từ chối thuộc về người đó, mỗi lỗi một lần. */
  readonly within: <T>(at: { readonly source: string; readonly userId: number }, run: () => Promise<T>) => Promise<T>;
}

const SOURCE = "auto-log";

/** Lỗi chung của một người trong một vòng: các ngày sau của họ không hỏi Jira nữa (206 AC-12). */
type Fault = "connection" | "jira";

const NOTHING_LOGGED: Omit<AutoLogRunResult, "outcome" | "leftLines"> = { stopped: null, loggedLines: 0, loggedMinutes: 0, uncertainLines: 0, checkLines: 0, guessedLines: 0, missingMinutes: null };

/** Điều cần cho một lần xét, đọc mới từ DB. */
interface DaySnapshot {
  readonly entries: readonly DraftEntry[];
  readonly version: number;
  readonly ruleSet: DraftRuleSet | null;
  readonly thresholdMinutes: number;
  readonly restDay: boolean;
}

type Verdict = { readonly kind: "finish"; readonly result: AutoLogRunResult } | { readonly kind: "write"; readonly lines: readonly AutoLogLine[] };

/**
 * Tự log nháp tới giờ hẹn (206, ADR-0077 mục 4, 5). `round` chạy tuần tự, một vòng tại một lúc: nhận ngày tới hạn của mọi người, rồi xét từng ngày
 * (người nào trước xong người đó, ngày cũ trước).
 *
 * Mỗi ngày: quá 24 giờ → lỡ; nháp vừa đổi, đang chờ AI hay đang log tay → đợi; vào cổng một lô của người đó → đọc nháp → đọc Jira, chọn dòng sạch, so
 * ngưỡng → kiểm danh tính → **đọc lại** lịch và dấu của từng dòng → ghi bằng `DraftBatchWriter`. Không ghi gì khi chưa chắc: không đọc được Jira thì
 * thử lại trong 1 giờ; đã gửi dòng nào thì không bao giờ tự chạy lại ngày đó. Mỗi ngày xong một dòng `[worklog] AUTO_LOG_RUN` chỉ mã và số.
 */
export class RunAutoLog {
  private current: Promise<void> | null = null;

  constructor(private readonly deps: RunAutoLogDeps) {}

  /** Một vòng. Đang có vòng khác thì đợi vòng đó, không chạy thêm. Không ném vì lỗi của một ngày. */
  round(): Promise<void> {
    this.current ??= this.runAll().finally(() => {
      this.current = null;
    });
    return this.current;
  }

  private async runAll(): Promise<void> {
    // Vòng chạy tuần tự trong một tiến trình (ADR-0015): hàng `running` lúc này là của lần chạy bị cắt ngang.
    // Mỗi hàng, mỗi người một lần thử riêng: dữ liệu hỏng của một người không được giữ chân người khác.
    for (const run of this.deps.runs.open()) if (run.status === "running") this.guarded(run.userId, () => this.settleInterrupted(run));
    for (const userId of this.deps.schedules.enabledUserIds()) {
      this.guarded(userId, () => {
        if (this.deps.unitOfWork.run(() => this.deps.claims.claim(userId)) > 0) this.signal(userId);
      });
    }

    const faults = new Map<number, Fault>();
    for (const { id } of this.deps.runs.open()) {
      const run = this.deps.runs.find(id); // có thể vừa bị bỏ vì người dùng đổi lịch trong lúc ngày trước đang chạy
      if (run === null || run.status !== "waiting" || (run.nextTryAt !== null && Date.parse(run.nextTryAt) > this.deps.clock.now().getTime())) continue;
      let fault: Fault | null;
      try {
        const step = () => this.step(run, faults.get(run.userId) ?? null);
        fault = await this.deps.within({ source: SOURCE, userId: run.userId }, step);
      } catch {
        fault = null; // lỗi bất ngờ của riêng ngày này
        this.failed(run.userId);
        this.guarded(run.userId, () => this.settleInterrupted(this.deps.runs.find(run.id) ?? run, this.deps.clock.now()));
      }
      if (fault !== null) faults.set(run.userId, fault);
    }
  }

  private guarded(userId: number, fn: () => void): void {
    try {
      fn();
    } catch {
      this.failed(userId);
    }
  }

  /** Lỗi bất ngờ: message có thể chứa nội dung nháp, chỉ in id. */
  private failed(userId: number): void {
    this.deps.errors?.report({ kind: "system", tool: "worklog-assistant", code: "auto_log_failed", source: SOURCE, userId });
    this.deps.log(`[worklog] AUTO_LOG_FAIL internal user=${userId}`);
  }

  /** Xét một ngày. Trả lỗi chung để các ngày sau của người này khỏi hỏi Jira. */
  private async step(run: AutoLogRun, fault: Fault | null): Promise<Fault | null> {
    const { userId, date } = run;
    const now = this.deps.clock.now();
    const count = this.deps.drafts.countOf(userId, date);
    const nothing = (outcome: AutoLogRunResult["outcome"], extra: Partial<AutoLogRunResult> = {}): null => {
      this.finish(run, { ...NOTHING_LOGGED, outcome, leftLines: count, ...extra });
      return null;
    };
    if (!this.deps.accounts.isActive(userId)) return nothing("skipped");
    if (isAutoLogMissed(run.dueAt, now)) return nothing(count === 0 ? "skipped" : run.firstTriedAt === null ? "missed" : "jira_error");
    if (isDraftBusy(this.deps.drafts.savedAtOf(userId, date), now)) {
      if (run.nextTryAt !== null) this.deps.runs.wait(run.id, null); // nháp vừa đổi: tính lại hạn thử lại từ lần xét sau
      return null;
    }
    if (this.deps.chat.isBusy(userId) || !this.deps.gate.tryEnter(userId)) return null;
    // Từ đây nháp của người này không đổi được cho tới khi rời cổng.
    try {
      const snapshot = this.read(run);
      if (snapshot === null) return this.cancel(run);
      if (snapshot.entries.length === 0 && snapshot.restDay) return nothing("skipped");
      const credential = this.deps.credentials.forUser(userId);
      if (fault === "connection" || !credential.ok) {
        nothing("connection");
        return "connection";
      }
      if (fault === "jira") return this.retry(run, now);
      this.deps.runs.start(run.id, now.toISOString());
      this.signal(userId);
      return await this.attempt(run, credential, snapshot, now);
    } finally {
      this.deps.gate.leave(userId);
    }
  }

  /** Trong cổng, Jira đang kết nối. */
  private async attempt(run: AutoLogRun, credential: JiraCredential, snapshot: DaySnapshot, startedAt: Date): Promise<Fault | null> {
    const facts = await this.readJira(run, snapshot);
    if (facts === "jira") return this.retry(run, startedAt);
    if (facts === "connection") return this.lost(run);
    const first = this.judge(run, snapshot, facts);
    if (first.kind === "finish") return this.close(run, first.result);
    const identity = await checkJiraIdentity(this.deps, credential, LOG_BATCH_CALL_TIMEOUT_MS);
    if (!identity.ok) {
      if (identity.error === "identity_check_failed") return this.retry(run, startedAt);
      return this.lost(run);
    }
    // Đọc Jira có thể mất cả phút: người dùng có thể vừa tắt lịch, đổi giờ, đổi ngưỡng, xoá hay thay token, hoặc vừa bị khoá.
    const latest = this.read(run);
    if (latest === null) return this.cancel(run);
    const now = this.deps.credentials.forUser(run.userId);
    if (!now.ok) return this.lost(run);
    if (now.baseUrl !== credential.baseUrl || now.patRef !== credential.patRef) return this.retry(run, startedAt); // danh tính vừa kiểm là của token cũ
    const verdict = this.judge(run, latest, facts);
    if (verdict.kind === "finish") return this.close(run, verdict.result);
    const clean = verdict.lines.filter(isCleanLine);
    const lines = clean.map((l) => l.entry as LoggableEntry); // dòng sạch không có mã chặn nên đủ ticket và giờ
    const batch = await this.deps.writer.write({
      trigger: "scheduled",
      credential,
      identity: identity.identity,
      lines,
      dates: [run.date],
      versions: new Map([[run.date, latest.version]]),
      ruleSet: latest.ruleSet,
      starts: new Map(clean.map((l) => [l.entry.id, l.start!])),
      onStarted: (batchId) => this.deps.runs.attachBatch(run.id, batchId, lines.length),
    });
    return this.finishWritten(run, lines, batch, startedAt);
  }

  /** `null` khi ngày này không còn được tự log: lịch tắt, giờ hẹn đã khác giờ lúc nhận, hoặc người đó không còn được dùng tool. */
  private read(run: AutoLogRun): DaySnapshot | null {
    const { userId, date } = run;
    if (!this.deps.accounts.isActive(userId)) return null;
    return this.deps.unitOfWork.run(() => {
      const due = this.stillDue(run);
      if (due === null) return null;
      const { schedule, daysOff } = due;
      return {
        entries: this.deps.drafts.entriesOfDates(userId, [date]),
        version: this.deps.drafts.versionsOf(userId, [date]).get(date) ?? 0,
        ruleSet: this.deps.rules.current(userId),
        thresholdMinutes: schedule.thresholdMinutes,
        restDay: !isWorkday(date) || daysOff.has(date),
      };
    });
  }

  /** Lịch và ngày nghỉ hiện tại nếu giờ hẹn của ngày này vẫn đúng như lúc nhận; `null` khi đã tắt hay đổi. Không đọc nháp. */
  private stillDue(run: AutoLogRun): { readonly schedule: AutoLogSchedule; readonly daysOff: ReadonlySet<VnDate> } | null {
    const { schedule } = this.deps.schedules.of(run.userId);
    const daysOff = allDaysOff(this.deps.dayOffs, run.userId, vnDateOf(this.deps.clock.now()));
    return schedule !== null && autoLogAtOf(run.date, schedule, daysOff)?.toISOString() === run.dueAt ? { schedule, daysOff } : null;
  }

  /** Worklog của ngày, và ticket của những dòng còn có thể sạch. Không dòng nào còn cơ hội thì không hỏi Jira. */
  private async readJira(run: AutoLogRun, snapshot: DaySnapshot): Promise<AutoLogJiraFacts | Fault> {
    const { userId, date } = run;
    const { entries } = snapshot;
    const unread: AutoLogJiraFacts = { worklogs: null, toolComments: new Map(), tickets: new Map() };
    const hopeful = autoLogLinesOf(entries, { today: vnDateOf(this.deps.clock.now()), ruleSet: snapshot.ruleSet, jira: unread }).filter((l) => l.reasons.length === 0);
    if (entries.length > 0 && hopeful.length === 0) return unread;
    const day = await this.deps.myWorklogs.day(userId, date);
    if (!day.ok) return day.error === "invalid_date" || (day.error === "jira_read_failed" && day.read.kind !== "unauthorized") ? "jira" : "connection";
    const worklogs: readonly ExistingWorklog[] = day.day.worklogs;
    const keys = [...new Set(hopeful.map((l) => l.entry.logTicket!))];
    if (keys.length === 0) return { ...unread, worklogs };
    const read = await this.deps.ticketTitles.read(userId, keys);
    if (!read.ok) return read.error === "invalid_input" ? "jira" : "connection";
    if (read.titles.stopped !== null) return "jira";
    const ids = worklogs.filter((w) => entries.some((e) => isSameTicketAndDay(e, w))).map((w) => w.id);
    return {
      worklogs,
      toolComments: ids.length === 0 ? new Map() : this.deps.logged.commentsOf(userId, ids),
      tickets: new Map(read.titles.tickets.flatMap((t) => (t.status === "unchecked" ? [] : [[t.key, t.status] as const]))),
    };
  }

  private judge(run: AutoLogRun, day: DaySnapshot, jira: AutoLogJiraFacts): Verdict {
    const lines = autoLogLinesOf(day.entries, { today: vnDateOf(this.deps.clock.now()), ruleSet: day.ruleSet, jira });
    const loggedSeconds = jira.worklogs === null ? null : jira.worklogs.reduce((sum, w) => sum + w.timeSpentSeconds, 0);
    const plan = autoLogDayPlanOf(lines, { hasRules: day.ruleSet !== null && day.ruleSet.rows.length > 0, thresholdMinutes: day.thresholdMinutes, loggedSeconds });
    const finish = (outcome: AutoLogRunResult["outcome"], missingMinutes: number | null = null) => ({ kind: "finish" as const, result: { ...NOTHING_LOGGED, outcome, leftLines: lines.length, missingMinutes } });
    switch (plan.outlook) {
      case "ready":
        return { kind: "write", lines };
      case "below_threshold":
        return finish("below_threshold", plan.missingMinutes);
      case "empty":
        return plan.missingMinutes === null || plan.missingMinutes === 0 || day.restDay ? finish("skipped") : finish("empty_draft", plan.missingMinutes);
      case "unchecked":
        throw new Error(`tự log: đã đọc Jira mà còn dòng chưa kiểm (run ${run.id})`); // bất biến của `readJira`
      default:
        return finish("no_clean_line");
    }
  }

  private finishWritten(run: AutoLogRun, sent: readonly LoggableEntry[], batch: LogBatchResultDto, startedAt: Date): Fault | null {
    const byId = new Map(sent.map((e) => [e.id, e]));
    const of = (status: LogBatchResultDto["results"][number]["status"]) => batch.results.filter((r) => r.status === status);
    const loggedEntries = of("logged").map((r) => byId.get(r.entryId)!);
    const uncertainLines = of("uncertain").length;
    const leftLines = Math.max(0, this.deps.drafts.countOf(run.userId, run.date) - uncertainLines);
    const outcome = writtenOutcomeOf({ logged: loggedEntries.length, uncertain: uncertainLines, left: leftLines, stopped: batch.stopped });
    const fault: Fault | null = batch.stopped === null ? null : batch.stopped === "unauthorized" ? "connection" : "jira";
    if (outcome === null) return this.retry(run, startedAt);
    const failures = of("failed").flatMap((r): AutoLogFailure[] => {
      const e = byId.get(r.entryId)!;
      return r.error === undefined ? [] : [{ entryId: e.id, logTicket: e.logTicket, durationMinutes: e.durationMinutes, description: e.description, error: r.error }];
    });
    this.finish(
      run,
      {
        outcome,
        stopped: batch.stopped,
        loggedLines: loggedEntries.length,
        loggedMinutes: loggedEntries.reduce((sum, e) => sum + e.durationMinutes, 0),
        leftLines,
        uncertainLines,
        checkLines: of("logged").filter((r) => (r.warnings?.length ?? 0) > 0).length,
        guessedLines: loggedEntries.filter((e) => e.dateGuessed).length,
        missingMinutes: null,
      },
      failures,
    );
    return fault;
  }

  /**
   * Lần chạy bị cắt ngang (app tắt, hoặc lỗi bất ngờ): chưa gửi dòng nào thì về đợi; đã gửi thì đóng với đúng những gì đã lưu, phần còn lại log tay
   * (206 AC-10). `failedAt` có = lỗi ngay trong vòng này: tính như một lần Jira lỗi để không lặp mãi.
   */
  private settleInterrupted(run: AutoLogRun, failedAt?: Date): void {
    if (run.status === "done") return;
    const progress = run.batchId === null ? null : this.deps.logged.progressOf(run.batchId);
    const uncertainLines = progress !== null && progress.sendingEntryId !== null ? 1 : 0;
    const total = this.deps.drafts.countOf(run.userId, run.date);
    const leftLines = Math.max(0, total - uncertainLines);
    const outcome = progress === null ? null : writtenOutcomeOf({ logged: progress.loggedLines, uncertain: uncertainLines, left: leftLines, stopped: "interrupted" });
    if (progress === null || outcome === null) {
      if (failedAt !== undefined) this.retry(run, failedAt);
      else this.deps.runs.wait(run.id, null);
      return;
    }
    const { loggedLines, loggedMinutes, checkLines } = progress;
    this.finish(run, { ...NOTHING_LOGGED, outcome, stopped: "interrupted", loggedLines, loggedMinutes, checkLines, leftLines, uncertainLines });
  }

  /** Chưa ghi gì mà Jira lỗi: hẹn thử lại, hoặc hết hạn thì báo. Lịch vừa đổi thì bỏ hàng, để giờ hẹn mới được nhận. */
  private retry(run: AutoLogRun, triedAt: Date): "jira" {
    if (this.stillDue(run) === null) {
      this.cancel(run);
      return "jira";
    }
    const firstTriedAt = run.firstTriedAt ?? triedAt.toISOString();
    const next = nextAutoLogRetryOf(firstTriedAt, this.deps.clock.now());
    if (next === null) {
      this.finish(run, { ...NOTHING_LOGGED, outcome: "jira_error", leftLines: this.deps.drafts.countOf(run.userId, run.date) });
      return "jira";
    }
    this.deps.runs.wait(run.id, { firstTriedAt, nextTryAt: next.toISOString() });
    this.signal(run.userId);
    return "jira";
  }

  /** Đóng một ngày chưa ghi gì, trừ khi lịch vừa đổi trong lúc đọc Jira. */
  private close(run: AutoLogRun, result: AutoLogRunResult): null {
    if (this.stillDue(run) === null) return this.cancel(run);
    this.finish(run, result);
    return null;
  }

  private lost(run: AutoLogRun): "connection" {
    this.close(run, { ...NOTHING_LOGGED, outcome: "connection", leftLines: this.deps.drafts.countOf(run.userId, run.date) });
    return "connection";
  }

  private cancel(run: AutoLogRun): null {
    this.deps.runs.remove(run.id);
    this.signal(run.userId);
    return null;
  }

  private finish(run: AutoLogRun, result: AutoLogRunResult, failures: readonly AutoLogFailure[] = []): void {
    this.deps.unitOfWork.run(() => this.deps.runs.finish(run.id, result, failures, this.deps.clock.now().toISOString()));
    this.deps.log(
      `[worklog] AUTO_LOG_RUN user=${run.userId} outcome=${result.outcome} logged=${result.loggedLines} left=${result.leftLines} uncertain=${result.uncertainLines} guessed=${result.guessedLines} stopped=${result.stopped ?? "-"} late=${isAutoLogLate(run.dueAt, run.claimedAt) ? 1 : 0}`,
    );
    this.signal(run.userId);
  }

  /** Báo các tab của người đó đọc lại lời nhắc, kết quả và nháp. */
  private signal(userId: number): void {
    this.deps.signals.signal([WORKLOG_REMINDER_TOPIC], { userId });
  }
}
