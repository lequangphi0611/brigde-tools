import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import { vnDateOf, type VnDate } from "../domain/vn-date.ts";
import { calendarMaxDateOf, calendarOf, calendarPeriodOf, readableRangeOf, type CalendarDay, type CalendarView, type CalendarWeek } from "../domain/worklog-calendar.ts";
import type { DayOffRepository } from "./day-off-repository.port.ts";
import type { JiraCredentials } from "./jira-credentials.ts";
import type { JiraReadFailureDto, ReadMyWorklogs } from "./read-my-worklogs.ts";

/** Query của `GET /calendar` (091 D-6): không khoá nào (tháng của hôm nay), hoặc đúng một trong `month` / `week`. */
export type WorklogCalendarQuery = { readonly month: string } | { readonly week: string } | Record<string, never>;

/** Response `GET /api/worklog-assistant/calendar` (091 D-6). Không worklog từng dòng, khoá ticket, địa chỉ Jira hay định danh Jira. */
export interface WorklogCalendarDto {
  readonly view: CalendarView;
  /** Cả kỳ (có thể gồm ngày tương lai). */
  readonly from: VnDate;
  readonly to: VnDate;
  /** Hôm nay theo giờ VN của server (của lần đọc khi có). */
  readonly today: VnDate;
  /** Hôm nay + 366. */
  readonly maxDate: VnDate;
  /** `null` khi cả kỳ ở tương lai (không gọi Jira). */
  readonly read: { readonly readAt: string; readonly readTime: string } | null;
  readonly totalSeconds: number | null;
  readonly weeks: readonly CalendarWeek[];
  readonly days: readonly CalendarDay[];
}

export type ReadWorklogCalendarResult =
  | { readonly ok: true; readonly calendar: WorklogCalendarDto }
  | { readonly ok: false; readonly error: "invalid_period"; readonly today: VnDate; readonly maxDate: VnDate }
  | { readonly ok: false; readonly error: "jira_url_not_set" | "not_connected" | "needs_reentry" }
  | { readonly ok: false; readonly error: "jira_read_failed"; readonly read: JiraReadFailureDto; readonly today: VnDate; readonly maxDate: VnDate };

export interface ReadWorklogCalendarDeps {
  readonly readMyWorklogs: ReadMyWorklogs;
  readonly dayOffs: DayOffRepository;
  /** Chỉ để biết trạng thái kết nối khi cả kỳ ở tương lai (không dùng token, không gọi Jira). */
  readonly credentials: JiraCredentials;
  readonly clock: Clock;
}

/**
 * Lịch worklog tháng/tuần của chính người dùng (091 D-2, D-5): (1) hôm nay từ `Clock`, kỳ từ query (sai → `invalid_period`, không gọi
 * Jira); (2) phần đọc `[from, min(to, today)]` → đúng một `ReadMyWorklogs.range` (lỗi map nguyên, không tổng nào); kỳ toàn tương lai →
 * chỉ `JiraCredentials.forUser` để có cùng ba lỗi 409, không gọi Jira; (3) ngày nghỉ của chính người này trong kỳ; (4) `calendarOf`, với
 * "hôm nay" của lần đọc khi có. Không lưu, không cache, không ghi log riêng (dòng `[jira] WORKLOG_READ` là của `range`).
 */
export class ReadWorklogCalendar {
  constructor(private readonly deps: ReadWorklogCalendarDeps) {}

  async read(userId: number, query: WorklogCalendarQuery, opts: { readonly signal?: AbortSignal } = {}): Promise<ReadWorklogCalendarResult> {
    const asked = vnDateOf(this.deps.clock.now());
    const period = calendarPeriodOf(query, asked);
    if (period === null) return { ok: false, error: "invalid_period", today: asked, maxDate: calendarMaxDateOf(asked) };

    let today = asked;
    let read: WorklogCalendarDto["read"] = null;
    const totals = new Map<VnDate, number>();
    const range = readableRangeOf(period, asked);
    if (range === null) {
      const credential = this.deps.credentials.forUser(userId);
      if (!credential.ok) return { ok: false, error: credential.reason };
    } else {
      const result = await this.deps.readMyWorklogs.range(userId, range.from, range.to, opts.signal ? { signal: opts.signal } : {});
      if (!result.ok) {
        switch (result.error) {
          case "jira_read_failed":
            return { ok: false, error: result.error, read: result.read, today: asked, maxDate: calendarMaxDateOf(asked) };
          case "invalid_date": // chỉ khi đồng hồ lùi giữa hai lần đọc: kỳ không còn đọc được theo "hôm nay" mới
            return { ok: false, error: "invalid_period", today: result.today, maxDate: calendarMaxDateOf(result.today) };
          default:
            return { ok: false, error: result.error };
        }
      }
      today = result.today;
      read = { readAt: result.readAt, readTime: result.readTime };
      for (const day of result.days) totals.set(day.date, day.totalSeconds);
    }

    const calendar = calendarOf(period, today, totals, this.deps.dayOffs.listBetween(userId, period.from, period.to));
    return {
      ok: true,
      calendar: { view: period.view, from: period.from, to: period.to, today, maxDate: calendarMaxDateOf(today), read, totalSeconds: calendar.totalSeconds, weeks: calendar.weeks, days: calendar.days },
    };
  }
}
