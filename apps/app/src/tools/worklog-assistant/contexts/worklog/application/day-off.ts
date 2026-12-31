import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { dayOffDecisionOf } from "../domain/day-off.ts";
import { vnDateOf, type VnDate } from "../domain/vn-date.ts";
import { calendarMaxDateOf } from "../domain/worklog-calendar.ts";
import type { AutoLogClaims } from "./auto-log-claims.ts";
import type { DayOffRepository } from "./day-off-repository.port.ts";

export interface SetDayOffDeps {
  readonly dayOffs: DayOffRepository;
  /** Ngày nghỉ đổi giờ hẹn tự log của ngày trước nó (206). */
  readonly claims: Pick<AutoLogClaims, "whileChanging">;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

export type SetDayOffResult =
  | { readonly ok: true; readonly date: VnDate; readonly dayOff: boolean }
  | { readonly ok: false; readonly error: "invalid_date"; readonly today: VnDate; readonly maxDate: VnDate }
  | { readonly ok: false; readonly error: "not_a_workday" };

/**
 * Đánh dấu / bỏ ngày nghỉ của chính người dùng (091 D-4, D-5). Người được sửa luôn là `userId` của người gọi (route truyền
 * `currentUserId`). Idempotent. Không cần kết nối Jira, không gọi Jira, không ghi log (ngày nghỉ là dữ liệu cá nhân, D-9).
 */
export class SetDayOff {
  constructor(private readonly deps: SetDayOffDeps) {}

  mark(userId: number, rawDate: string): SetDayOffResult {
    return this.apply(userId, rawDate, true);
  }

  unmark(userId: number, rawDate: string): SetDayOffResult {
    return this.apply(userId, rawDate, false);
  }

  private apply(userId: number, rawDate: string, dayOff: boolean): SetDayOffResult {
    const now = this.deps.clock.now();
    const today = vnDateOf(now);
    const decision = dayOffDecisionOf(rawDate, today);
    if (!decision.ok) return decision.error === "invalid_date" ? { ok: false, error: "invalid_date", today, maxDate: calendarMaxDateOf(today) } : { ok: false, error: decision.error };
    this.deps.unitOfWork.run(() =>
      this.deps.claims.whileChanging(userId, () => (dayOff ? this.deps.dayOffs.mark(userId, decision.date, now.toISOString()) : this.deps.dayOffs.unmark(userId, decision.date))),
    );
    return { ok: true, date: decision.date, dayOff };
  }
}
