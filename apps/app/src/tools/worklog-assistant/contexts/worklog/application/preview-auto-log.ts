import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { autoLogDayPlanOf, autoLogLinesOf, type AutoLogLine, type AutoLogOutlook, type AutoLogStayReason } from "../domain/auto-log-plan.ts";
import { autoLogAtOf, isAutoLogPassed } from "../domain/auto-log-schedule.ts";
import { isSameTicketAndDay, type ExistingWorklog } from "../domain/duplicate-check.ts";
import { vnDateOf, type VnDate } from "../domain/vn-date.ts";
import { draftDateOf, type DraftEntry } from "../domain/worklog-draft.ts";
import type { ActiveRuleSetReader } from "./active-rule-set-reader.port.ts";
import { allDaysOff } from "./auto-log-schedule.ts";
import type { AutoLogScheduleRepository } from "./auto-log-schedule-repository.port.ts";
import type { DayOffRepository } from "./day-off-repository.port.ts";
import type { DraftRepository } from "./draft-repository.port.ts";
import type { JiraCredential, JiraCredentials } from "./jira-credentials.ts";
import type { JiraReadCache } from "./jira-read-cache.ts";
import type { LoggedWorklogRepository } from "./logged-worklog-repository.port.ts";
import type { ReadMyWorklogs } from "./read-my-worklogs.ts";
import type { ReadTicketTitles } from "./read-ticket-titles.ts";

/** `none`: không gọi Jira; `missing`: đọc phần còn thiếu; `fresh`: đọc lại hết ("Kiểm lại"). */
export type AutoLogPreviewCheck = "none" | "missing" | "fresh";

export type AutoLogPreviewState = "off" | "weekday_off" | "passed" | "connection_lost" | AutoLogOutlook;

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
  readonly lines: readonly { readonly entryId: number; readonly reasons: readonly AutoLogStayReason[] }[];
}

export type PreviewAutoLogResult = { readonly ok: true; readonly preview: AutoLogPreviewDto } | { readonly ok: false; readonly error: "invalid_date" };

export interface PreviewAutoLogDeps {
  readonly schedules: Pick<AutoLogScheduleRepository, "of">;
  readonly dayOffs: Pick<DayOffRepository, "listBetween">;
  readonly credentials: Pick<JiraCredentials, "forUser">;
  readonly drafts: Pick<DraftRepository, "versionsOf" | "entriesOfDates">;
  readonly rules: ActiveRuleSetReader;
  readonly logged: Pick<LoggedWorklogRepository, "commentsOf">;
  readonly myWorklogs: Pick<ReadMyWorklogs, "day">;
  readonly ticketTitles: Pick<ReadTicketTitles, "read">;
  readonly cache: Pick<JiraReadCache, "dayOf" | "ticketsOf" | "failedRecently" | "recordFailure" | "forget">;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

/** Ngày sẽ tự log nếu không gì đổi: đủ dữ liệu để xét từng dòng và để biết còn phải hỏi Jira điều gì. */
interface Due {
  readonly credential: JiraCredential;
  readonly lines: readonly AutoLogLine[];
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

  /** Dựng câu trả lời từ dữ liệu đang có, không gọi Jira. `due: null` = có hỏi Jira cũng không đổi kết luận. */
  private compute(userId: number, date: VnDate): { readonly preview: AutoLogPreviewDto; readonly due: Due | null } {
    const now = this.deps.clock.now();
    const today = vnDateOf(now);
    const { schedule, daysOff, version, entries } = this.deps.unitOfWork.run(() => ({
      schedule: this.deps.schedules.of(userId).schedule,
      daysOff: allDaysOff(this.deps.dayOffs, userId, today),
      version: this.deps.drafts.versionsOf(userId, [date]).get(date) ?? 0,
      entries: this.deps.drafts.entriesOfDates(userId, [date]),
    }));
    const at = schedule === null ? null : autoLogAtOf(date, schedule, daysOff);
    const base = {
      date, today, now: now.toISOString(), version, at: at?.toISOString() ?? null, jira: "unchecked" as const, thresholdMinutes: schedule?.thresholdMinutes ?? null,
      loggedMinutes: null, cleanMinutes: 0, missingMinutes: null, cleanLines: 0, totalLines: entries.length, lines: [],
    };
    const only = (state: AutoLogPreviewState) => ({ preview: { ...base, state }, due: null });
    if (schedule === null || !schedule.enabled) return only("off");
    if (at === null) return only("weekday_off");
    if (isAutoLogPassed(at, now)) return only("passed");
    const credential = this.deps.credentials.forUser(userId);
    if (!credential.ok) return only("connection_lost");
    if (entries.length === 0) return only("empty");

    const ruleSet = this.deps.rules.current(userId);
    const worklogs = this.deps.cache.dayOf(credential, date);
    const keys = new Set(entries.flatMap((e) => (e.logTicket === null ? [] : [e.logTicket])));
    const tickets = this.deps.cache.ticketsOf(credential, keys);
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
    const plan = autoLogDayPlanOf(lines, { hasRules: ruleSet !== null && ruleSet.rows.length > 0, thresholdMinutes: schedule.thresholdMinutes, loggedSeconds });
    return {
      preview: {
        ...base,
        state: plan.outlook,
        jira: worklogs !== null && tickets.size === keys.size ? "checked" : "unchecked",
        loggedMinutes: loggedSeconds === null ? null : Math.floor(loggedSeconds / 60),
        cleanMinutes: plan.cleanMinutes,
        missingMinutes: plan.missingMinutes,
        cleanLines: plan.cleanLines,
        lines: lines.map((l) => ({ entryId: l.entry.id, reasons: l.reasons })),
      },
      due: { credential, lines },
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
