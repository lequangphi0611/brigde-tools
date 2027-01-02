import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import { dueReminderOf, reminderTimesOf, type DueReminder, type ReminderTime, type ReminderTimesResult } from "../domain/reminder-time.ts";
import { vnDateOf, type VnDate } from "../domain/vn-date.ts";
import type { AutoLogResultDto, AutoLogResults } from "./auto-log-results.ts";
import type { ReminderTimeRepository } from "./reminder-time-repository.port.ts";
import type { ShortDayStatus, ShortDayTracker } from "./short-day-tracker.ts";

/** Response `GET /api/worklog-assistant/reminder` (092 D-6). Không danh sách ngày, worklog, khoá ticket, địa chỉ Jira, token, định danh Jira. */
export interface WorklogReminderDto {
  /** Hôm nay theo giờ VN của server. */
  readonly today: VnDate;
  /** ISO UTC của server lúc trả lời. */
  readonly now: string;
  /** Giờ nhắc của chính người dùng, tăng dần. */
  readonly times: readonly ReminderTime[];
  /** Mốc nhắc đã tới gần nhất hôm nay. */
  readonly due: DueReminder | null;
  readonly shortDays: ShortDayStatus;
  /** (206) Kết quả tự log chưa đóng, ngày cũ trước; khoá chỉ có khi có ít nhất một. */
  readonly autoLogResults?: readonly AutoLogResultDto[];
}

/**
 * Nhắc log work của chính người gọi (092 D-5): giờ nhắc, mốc nhắc đã tới (giờ VN của `Clock`) và bản đếm ngày thiếu. Không ghi gì (ngoài
 * việc bản đếm có thể khởi động một lần làm mới ở nền), không bao giờ chờ Jira.
 */
export class ReadWorklogReminder {
  constructor(private readonly deps: { readonly clock: Clock; readonly times: Pick<ReminderTimeRepository, "listOf">; readonly shortDays: Pick<ShortDayTracker, "statusOf">; readonly autoLog: Pick<AutoLogResults, "unseen"> }) {}

  read(userId: number): WorklogReminderDto {
    const now = this.deps.clock.now();
    const times = this.deps.times.listOf(userId);
    const results = this.deps.autoLog.unseen(userId);
    return {
      today: vnDateOf(now), now: now.toISOString(), times, due: dueReminderOf(times, now), shortDays: this.deps.shortDays.statusOf(userId),
      ...(results.length === 0 ? {} : { autoLogResults: results }),
    };
  }
}

export type SetReminderTimesResult = { readonly ok: true; readonly times: readonly ReminderTime[] } | Exclude<ReminderTimesResult, { readonly ok: true }>;

/**
 * Đặt giờ nhắc (092 D-5): kiểm bằng `reminderTimesOf` (lỗi có mã, danh sách cũ giữ nguyên); hợp lệ → thay TOÀN BỘ danh sách của chính
 * `userId` trong một transaction (`created_at` từ `Clock`). Không gọi Jira, không cần kết nối Jira, không log.
 */
export class SetReminderTimes {
  constructor(private readonly deps: { readonly clock: Clock; readonly times: ReminderTimeRepository }) {}

  set(userId: number, raw: readonly unknown[]): SetReminderTimesResult {
    const parsed = reminderTimesOf(raw);
    if (!parsed.ok) return parsed;
    this.deps.times.replace(userId, parsed.times, this.deps.clock.now().toISOString());
    return { ok: true, times: parsed.times };
  }
}
