import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import { autoLogAtOf, autoLogDueOf } from "../domain/auto-log-schedule.ts";
import { vnDateOf } from "../domain/vn-date.ts";
import type { AutoLogRunRepository } from "./auto-log-run-repository.port.ts";
import type { AutoLogScheduleRepository } from "./auto-log-schedule-repository.port.ts";
import type { DayOffRepository } from "./day-off-repository.port.ts";
import { allDaysOff } from "./days-off.ts";

export interface AutoLogClaimsDeps {
  readonly schedules: Pick<AutoLogScheduleRepository, "of" | "setCheckedUntil">;
  readonly dayOffs: Pick<DayOffRepository, "listBetween">;
  readonly runs: Pick<AutoLogRunRepository, "claim" | "waitingOf" | "remove">;
  readonly clock: Clock;
}

/**
 * Nhận các ngày nháp tới giờ hẹn theo mốc đã xét của từng người (206, ADR-0077 mục 4). Mọi hàm gọi trong `UnitOfWork.run` của bên gọi. Chỉ đọc và
 * ghi DB, không gọi Jira.
 */
export class AutoLogClaims {
  constructor(private readonly deps: AutoLogClaimsDeps) {}

  /**
   * Nhận mọi ngày có giờ hẹn trong (mốc, bây giờ] rồi dời mốc tới bây giờ. Chưa có mốc, hoặc mốc ở tương lai (đồng hồ máy từng chạy sai) → coi như
   * bây giờ. Trả số ngày vừa nhận.
   */
  claim(userId: number): number {
    const now = this.deps.clock.now();
    const { schedule, checkedUntil } = this.deps.schedules.of(userId);
    if (schedule === null) return 0;
    const after = checkedUntil === null ? now : new Date(Math.min(Date.parse(checkedUntil), now.getTime()));
    const due = autoLogDueOf(schedule, allDaysOff(this.deps.dayOffs, userId, vnDateOf(now)), after, now);
    const claimed = due.filter(({ date, at }) => this.deps.runs.claim(userId, date, at.toISOString(), now.toISOString())).length;
    // Chưa có gì tới giờ thì để nguyên mốc: khoảng (mốc cũ, bây giờ] vừa xét là rỗng, và mọi lần đổi cấu hình đều qua `whileChanging`. Nhịp thường không ghi DB.
    if (due.length > 0 || checkedUntil !== after.toISOString()) this.deps.schedules.setCheckedUntil(userId, now.toISOString());
    return claimed;
  }

  /**
   * Đổi lịch hay ngày nghỉ của một người: nhận ngày tới hạn theo cấu hình **cũ**, đổi, đặt mốc là bây giờ, rồi bỏ hàng còn đợi mà giờ hẹn nay đã khác
   * hoặc không còn. Nhờ vậy một lần đổi không bao giờ làm ngày nào tới hạn ngay, mà giờ mới còn ở phía trước thì vẫn nhận được (205 AC-10).
   */
  whileChanging<T>(userId: number, change: () => T): T {
    this.claim(userId);
    const changed = change();
    const now = this.deps.clock.now();
    this.deps.schedules.setCheckedUntil(userId, now.toISOString()); // lần lưu đầu tiên: hàng vừa mới có
    const { schedule } = this.deps.schedules.of(userId);
    const daysOff = allDaysOff(this.deps.dayOffs, userId, vnDateOf(now));
    for (const run of this.deps.runs.waitingOf(userId)) {
      const at = schedule === null ? null : autoLogAtOf(run.date, schedule, daysOff);
      if (at?.toISOString() !== run.dueAt) this.deps.runs.remove(run.id);
    }
    return changed;
  }
}
