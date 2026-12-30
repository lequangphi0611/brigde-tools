import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { autoLogDayPlanOf, autoLogLinesOf, type AutoLogLine, type AutoLogOutlook, type AutoLogStayReason } from "../domain/auto-log-plan.ts";
import { AUTO_LOG_THRESHOLD, autoLogAtOf, isAutoLogPassed } from "../domain/auto-log-schedule.ts";
import { isSameTicketAndDay, type ExistingWorklog } from "../domain/duplicate-check.ts";
import type { LogLineError } from "../domain/log-batch.ts";
import { vnDateOf, type VnDate } from "../domain/vn-date.ts";
import { draftDateOf, type DraftEntry } from "../domain/worklog-draft.ts";
import type { ActiveRuleSetReader } from "./active-rule-set-reader.port.ts";
import { autoLogResultOf, type AutoLogResultDto } from "./auto-log-results.ts";
import type { AutoLogRun, AutoLogRunRepository } from "./auto-log-run-repository.port.ts";
import type { AutoLogScheduleRepository } from "./auto-log-schedule-repository.port.ts";
import type { DayOffRepository } from "./day-off-repository.port.ts";
import { allDaysOff } from "./days-off.ts";
import type { DraftRepository } from "./draft-repository.port.ts";
import type { JiraCredential, JiraCredentials } from "./jira-credentials.ts";
import type { JiraReadCache } from "./jira-read-cache.ts";
import type { LogBatchGate } from "./log-batch-gate.ts";
import type { LoggedWorklogRepository } from "./logged-worklog-repository.port.ts";
import type { ReadMyWorklogs } from "./read-my-worklogs.ts";
import type { ReadTicketTitles } from "./read-ticket-titles.ts";

/** `none`: không gọi Jira; `missing`: đọc phần còn thiếu; `fresh`: đọc lại hết ("Kiểm lại"). */
export type AutoLogPreviewCheck = "none" | "missing" | "fresh";

/**
 * Bốn trạng thái cuối là của ngày đã tới giờ hẹn (206): `waiting_idle` đợi tới lượt hoặc đợi sửa xong, `running` đang log, `retrying` đợi thử lại
 * Jira (`retryAt`), `done` đã có kết quả (`result`).
 */
export type AutoLogPreviewState = "off" | "weekday_off" | "passed" | "connection_lost" | AutoLogOutlook | "waiting_idle" | "running" | "retrying" | "done";

/** Response `GET /auto-log/preview` (205). Không ticket, mô tả hay địa chỉ Jira: bảng nháp đã có. */
export interface AutoLogPreviewDto {
  readonly date: VnDate;
  readonly today: VnDate;
  /** ISO UTC của server lúc trả lời: "còn 20 giờ" tính theo giờ này. */
  readonly now: string;
  /** Phiên bản nháp đã dùng để tính. */
  readonly version: number;
  readonly state: AutoLogPreviewState;
  readonly at: string | null;
  readonly jira: "checked" | "unchecked";
  readonly thresholdMinutes: number | null;
  readonly loggedMinutes: number | null;
  readonly cleanMinutes: number;
  readonly missingMinutes: number | null;
  readonly cleanLines: number;
  readonly totalLines: number;
  /** `failure`: câu Jira từ chối dòng này trong lần tự log, chỉ khi dòng chưa sửa từ lúc đó. */
  readonly lines: readonly { readonly entryId: number; readonly reasons: readonly AutoLogStayReason[]; readonly failure?: LogLineError }[];
  /** Chỉ có khi `retrying`. ISO UTC. */
  readonly retryAt?: string;
  /** Chỉ có khi `running` và đã tới bước ghi. */
  readonly plannedLines?: number;
  /** Chỉ có khi `done`. */
  readonly result?: AutoLogResultDto;
}

export type PreviewAutoLogResult = { readonly ok: true; readonly preview: AutoLogPreviewDto } | { readonly ok: false; readonly error: "invalid_date" };

export interface PreviewAutoLogDeps {
  readonly schedules: Pick<AutoLogScheduleRepository, "of">;
  readonly runs: Pick<AutoLogRunRepository, "of" | "failuresOf">;
  readonly dayOffs: Pick<DayOffRepository, "listBetween">;
  readonly credentials: Pick<JiraCredentials, "forUser">;
  readonly drafts: Pick<DraftRepository, "versionsOf" | "entriesOfDates">;
  readonly rules: ActiveRuleSetReader;
  readonly logged: Pick<LoggedWorklogRepository, "commentsOf" | "undoCountsOf">;
  readonly myWorklogs: Pick<ReadMyWorklogs, "day">;
  readonly ticketTitles: Pick<ReadTicketTitles, "read">;
  readonly cache: Pick<JiraReadCache, "dayOf" | "ticketsOf" | "failedRecently" | "recordFailure" | "forget">;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly gate?: Pick<LogBatchGate, "publishedVersion">;
}

/** Ngày sẽ tự log nếu không gì đổi: đủ dữ liệu để xét từng dòng và để biết còn phải hỏi Jira điều gì. */
interface Due {
  readonly credential: JiraCredential;
  readonly lines: readonly AutoLogLine[];
}

type ReachedPart = Pick<AutoLogPreviewDto, "state" | "retryAt" | "plannedLines" | "result">;

/** Phần câu trả lời do hàng lần chạy quyết định. Đã xét mà không có gì để báo thì chỉ là ngày đã qua giờ. */
function reachedOf(run: AutoLogRun, logged: PreviewAutoLogDeps["logged"], now: Date): ReachedPart {
  switch (run.status) {
    case "waiting":
      return run.nextTryAt === null ? { state: "waiting_idle" } : { state: "retrying", retryAt: run.nextTryAt };
    case "running":
      return { state: "running", ...(run.plannedLines === null ? {} : { plannedLines: run.plannedLines }) };
    default: {
      const result = autoLogResultOf(run, logged, now);
      return result === null ? { state: "passed" } : { state: "done", result };
    }
  }
}

/**
 * Nhìn trước điều sẽ xảy ra với nháp của một ngày lúc tự log (205 AC-7, AC-8, AC-10), cho bảng nháp. Chỉ là **dự kiến**: lần chạy thật (206) tính lại từ
 * đầu với Jira. Đọc Jira qua `ReadMyWorklogs` và `ReadTicketTitles`, đều nạp vào `JiraReadCache`; câu trả lời luôn dựng từ cache đó cộng nháp hiện tại, nên
 * sau mỗi lần nháp tự lưu chỉ ticket mới mới phải hỏi Jira. Đọc Jira lỗi không phải là lỗi: trả phần code tự biết, `jira: "unchecked"`.
 */
export class PreviewAutoLog {
  constructor(private readonly deps: PreviewAutoLogDeps) {}

  async preview(userId: number, rawDate: string, check: AutoLogPreviewCheck, opts: { readonly signal?: AbortSignal } = {}): Promise<PreviewAutoLogResult> {
    const date = draftDateOf(rawDate, vnDateOf(this.deps.clock.now()));
    if (date === null) return { ok: false, error: "invalid_date" };
    const known = this.compute(userId, date);
    if (check === "none" || known.due === null) return { ok: true, preview: known.preview };
    const asked = await this.askJira(date, known.due, check === "fresh", opts.signal);
    return { ok: true, preview: asked ? this.compute(userId, date).preview : known.preview };
  }

  /** Cùng phiên bản với `GET /drafts`: lô đang chạy thì là phiên bản trước lô. */
  private publishedVersion(userId: number, date: VnDate): number {
    const version = this.deps.drafts.versionsOf(userId, [date]).get(date) ?? 0;
    return this.deps.gate?.publishedVersion(userId, date, version) ?? version;
  }

  /** Dựng câu trả lời từ dữ liệu đang có, không gọi Jira. `due: null` = có hỏi Jira cũng không đổi kết luận. */
  private compute(userId: number, date: VnDate): { readonly preview: AutoLogPreviewDto; readonly due: Due | null } {
    const now = this.deps.clock.now();
    const today = vnDateOf(now);
    const { schedule, checkedUntil, run, failures, daysOff, version, entries } = this.deps.unitOfWork.run(() => {
      const row = this.deps.runs.of(userId, date);
      return {
        ...this.deps.schedules.of(userId),
        run: row,
        failures: row?.status === "done" ? this.deps.runs.failuresOf(row.id) : [],
        daysOff: allDaysOff(this.deps.dayOffs, userId, today),
        version: this.publishedVersion(userId, date),
        entries: this.deps.drafts.entriesOfDates(userId, [date]),
      };
    });
    const planned = schedule === null ? null : autoLogAtOf(date, schedule, daysOff);
    // Ngày đã xét rồi thì hàng của nó thắng mọi thứ tính lại từ lịch, kể cả khi lịch nay đã tắt hay đổi giờ (206).
    const reached = run === null ? null : reachedOf(run, this.deps.logged, now);
    const base = {
      date, today, now: now.toISOString(), version, at: run?.dueAt ?? planned?.toISOString() ?? null, jira: "unchecked" as const, thresholdMinutes: schedule?.thresholdMinutes ?? null,
      loggedMinutes: null, cleanMinutes: 0, missingMinutes: null, cleanLines: 0, totalLines: entries.length, lines: [],
    };
    const only = (part: Partial<AutoLogPreviewDto> & Pick<AutoLogPreviewDto, "state">) => ({ preview: { ...base, ...part }, due: null });
    let over: ReachedPart | null = reached;
    if (over === null) {
      if (schedule === null || !schedule.enabled) return only({ state: "off" });
      if (planned === null) return only({ state: "weekday_off" });
      // Vừa tới giờ mà bộ hẹn giờ chưa kịp nhận: mốc đã xét còn trước giờ hẹn.
      if (isAutoLogPassed(planned, now)) {
        if (checkedUntil === null || Date.parse(checkedUntil) >= planned.getTime()) return only({ state: "passed" });
        over = { state: "waiting_idle" };
      }
    }
    if (over?.state === "passed" || over?.state === "running") return only(over);
    const credential = this.deps.credentials.forUser(userId);
    if (!credential.ok && over === null) return only({ state: "connection_lost" });
    if (entries.length === 0) return only(over ?? { state: "empty" });

    const ruleSet = this.deps.rules.current(userId);
    const worklogs = credential.ok ? this.deps.cache.dayOf(credential, date) : null;
    const keys = new Set(entries.flatMap((e) => (e.logTicket === null ? [] : [e.logTicket])));
    const tickets = credential.ok ? this.deps.cache.ticketsOf(credential, keys) : new Map();
    const lines = autoLogLinesOf(entries, {
      today,
      ruleSet,
      jira: {
        worklogs,
        toolComments: this.commentsOf(userId, entries, worklogs ?? []),
        tickets,
      },
    });
    const loggedSeconds = worklogs === null ? null : worklogs.reduce((sum, w) => sum + w.timeSpentSeconds, 0);
    const plan = autoLogDayPlanOf(lines, { hasRules: ruleSet !== null && ruleSet.rows.length > 0, thresholdMinutes: schedule?.thresholdMinutes ?? AUTO_LOG_THRESHOLD.defaultMinutes, loggedSeconds });
    return {
      preview: {
        ...base,
        state: plan.outlook,
        jira: worklogs !== null && tickets.size === keys.size ? "checked" : "unchecked",
        loggedMinutes: loggedSeconds === null ? null : Math.floor(loggedSeconds / 60),
        cleanMinutes: plan.cleanMinutes,
        missingMinutes: plan.missingMinutes,
        cleanLines: plan.cleanLines,
        lines: lines.map((l) => {
          const failure = failures.find((f) => f.entryId === l.entry.id && f.logTicket === l.entry.logTicket && f.durationMinutes === l.entry.durationMinutes && f.description === l.entry.description);
          return { entryId: l.entry.id, reasons: l.reasons, ...(failure === undefined ? {} : { failure: failure.error }) };
        }),
        ...over,
      },
      due: credential.ok ? { credential, lines } : null,
    };
  }

  private commentsOf(userId: number, entries: readonly DraftEntry[], worklogs: readonly ExistingWorklog[]): ReadonlyMap<string, string> {
    const ids = worklogs.filter((w) => entries.some((e) => isSameTicketAndDay(e, w))).map((w) => w.id);
    return ids.length === 0 ? new Map() : this.deps.logged.commentsOf(userId, ids);
  }

  /**
   * Hỏi Jira phần chưa biết, tuần tự: worklog của ngày rồi ticket (dòng có thể log trước). Trả `false` khi không hỏi gì. Vừa đọc lỗi thì đợi, trừ khi
   * người dùng bấm "Kiểm lại". Request bị huỷ không tính là Jira lỗi.
   */
  private async askJira(date: VnDate, due: Due, fresh: boolean, signal: AbortSignal | undefined): Promise<boolean> {
    const { credential } = due;
    const { userId } = credential;
    if (fresh) this.deps.cache.forget(userId);
    if (this.deps.cache.failedRecently(credential)) return false;
    // Dòng chưa có lý do ở lại thì đọc ticket trước: hết hạn đọc giữa chừng vẫn biết điều đáng biết nhất.
    const byNeed = [...due.lines.filter((l) => l.reasons.length === 0), ...due.lines];
    const keys = [...new Set(byNeed.flatMap((l) => (l.entry.logTicket === null ? [] : [l.entry.logTicket])))];
    const known = this.deps.cache.ticketsOf(credential, keys);
    const missing = keys.filter((k) => !known.has(k));
    const needsDay = this.deps.cache.dayOf(credential, date) === null;
    if (!needsDay && missing.length === 0) return false;

    const opts = signal === undefined ? {} : { signal };
    const failed = (): true => {
      if (signal?.aborted !== true) this.deps.cache.recordFailure(credential);
      return true;
    };
    if (needsDay && !(await this.deps.myWorklogs.day(userId, date, opts)).ok) return failed();
    if (missing.length === 0) return true;
    const titles = await this.deps.ticketTitles.read(userId, missing, opts);
    return titles.ok && titles.titles.stopped === null ? true : failed();
  }
}
