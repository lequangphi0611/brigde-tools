import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { AUTO_LOG_THRESHOLD, autoLogScheduleOf, DEFAULT_AUTO_LOG_DAYS, earliestOpenDate, nextAutoLogOf, type AutoLogDay, type AutoLogDayInput, type AutoLogSchedule, type AutoLogScheduleResult } from "../domain/auto-log-schedule.ts";
import { vnDateOf, type VnDate } from "../domain/vn-date.ts";
import type { AutoLogClaims } from "./auto-log-claims.ts";
import type { AutoLogRunRepository } from "./auto-log-run-repository.port.ts";
import type { AutoLogScheduleRepository } from "./auto-log-schedule-repository.port.ts";
import type { DayOffRepository } from "./day-off-repository.port.ts";
import { allDaysOff } from "./days-off.ts";
import type { JiraCredentials } from "./jira-credentials.ts";

type ConnectionProblem = "jira_url_not_set" | "not_connected" | "needs_reentry";

/** Response `GET` và `PUT /auto-log/schedule` (205). Không token, địa chỉ hay định danh Jira. */
export interface AutoLogScheduleView {
  readonly today: VnDate;
  /** ISO UTC của server lúc trả lời. */
  readonly now: string;
  readonly enabled: boolean;
  readonly everEnabled: boolean;
  /** Giờ đã đặt; chưa lưu lần nào thì là giờ điền sẵn. */
  readonly days: readonly AutoLogDay[];
  readonly thresholdMinutes: number;
  readonly connection: "connected" | ConnectionProblem;
  readonly next: { readonly at: string; readonly dates: readonly VnDate[] } | null;
  readonly hintAvailable: boolean;
}

export interface AutoLogScheduleDeps {
  readonly schedules: AutoLogScheduleRepository;
  readonly dayOffs: Pick<DayOffRepository, "listBetween">;
  readonly credentials: Pick<JiraCredentials, "forUser">;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

/** Lịch tự log của chính người gọi (205 AC-1, AC-2, AC-5). Chỉ đọc DB, không gọi Jira. */
export class ReadAutoLogSchedule {
  constructor(private readonly deps: AutoLogScheduleDeps & { readonly runs: Pick<AutoLogRunRepository, "datesFrom"> }) {}

  read(userId: number): AutoLogScheduleView {
    const now = this.deps.clock.now();
    const today = vnDateOf(now);
    const { stored, daysOff, handled } = this.deps.unitOfWork.run(() => {
      const off = allDaysOff(this.deps.dayOffs, userId, today);
      return { stored: this.deps.schedules.of(userId), daysOff: off, handled: new Set(this.deps.runs.datesFrom(userId, earliestOpenDate(today, off))) };
    });
    const schedule: AutoLogSchedule = stored.schedule ?? { enabled: false, days: DEFAULT_AUTO_LOG_DAYS, thresholdMinutes: AUTO_LOG_THRESHOLD.defaultMinutes };
    const credential = this.deps.credentials.forUser(userId);
    const next = nextAutoLogOf(schedule, daysOff, now, handled);
    return {
      today,
      now: now.toISOString(),
      enabled: schedule.enabled,
      everEnabled: stored.everEnabled,
      days: schedule.days,
      thresholdMinutes: schedule.thresholdMinutes,
      connection: credential.ok ? "connected" : credential.reason,
      next: next === null ? null : { at: next.at.toISOString(), dates: next.dates },
      hintAvailable: credential.ok && !stored.everEnabled && !stored.hintDismissed,
    };
  }
}

/**
 * Thân `PUT /auto-log/schedule`. Vắng `enabled` = chỉ sửa giờ, giữ nguyên đang bật hay tắt: tab mở từ trước không bật lại được lịch vừa bị tắt ở
 * nơi khác mà không qua lời đồng ý.
 */
export type SetAutoLogScheduleCommand =
  | { readonly enabled: false }
  | { readonly enabled?: true | undefined; readonly days: readonly AutoLogDayInput[]; readonly thresholdMinutes: number };

export type SetAutoLogScheduleResult = { readonly ok: true; readonly view: AutoLogScheduleView } | Exclude<AutoLogScheduleResult, { readonly ok: true }> | { readonly ok: false; readonly error: ConnectionProblem };

/**
 * Đặt, sửa, tắt lịch tự log của chính người gọi (205 AC-2, AC-5, AC-13). Bật là lời đồng ý ghi lên Jira khi không ai ngồi trước máy (ADR-0077), nên
 * chuyển từ tắt sang bật đòi Jira đang kết nối. Tắt luôn được và giữ giờ. Không gọi Jira, không log worklog nào. Mỗi lần đổi nhận trước các ngày đã
 * tới giờ theo lịch cũ (206, `AutoLogClaims`).
 */
export class SetAutoLogSchedule {
  constructor(private readonly deps: AutoLogScheduleDeps & { readonly claims: Pick<AutoLogClaims, "whileChanging">; readonly view: Pick<ReadAutoLogSchedule, "read">; readonly log: (line: string) => void }) {}

  set(userId: number, command: SetAutoLogScheduleCommand): SetAutoLogScheduleResult {
    const at = this.deps.clock.now().toISOString();
    if (command.enabled === false) {
      const wasOn = this.deps.unitOfWork.run(() => {
        const before = this.deps.schedules.of(userId).schedule?.enabled === true;
        this.deps.claims.whileChanging(userId, () => this.deps.schedules.turnOff(userId, at));
        return before;
      });
      if (wasOn) this.deps.log(`[worklog] AUTO_LOG user=${userId} enabled=off`);
      return { ok: true, view: this.deps.view.read(userId) };
    }
    const parsed = autoLogScheduleOf(command);
    if (!parsed.ok) return parsed;
    const credential = this.deps.credentials.forUser(userId);
    const saved = this.deps.unitOfWork.run((): { readonly turnedOn: boolean } | { readonly error: ConnectionProblem } => {
      const wasOn = this.deps.schedules.of(userId).schedule?.enabled === true;
      const turnedOn = command.enabled === true && !wasOn;
      if (turnedOn && !credential.ok) return { error: credential.reason };
      this.deps.claims.whileChanging(userId, () => this.deps.schedules.save(userId, { ...parsed.schedule, enabled: wasOn || turnedOn }, at));
      return { turnedOn };
    });
    if ("error" in saved) return { ok: false, error: saved.error };
    if (saved.turnedOn) this.deps.log(`[worklog] AUTO_LOG user=${userId} enabled=on weekdays=${parsed.schedule.days.length}`);
    return { ok: true, view: this.deps.view.read(userId) };
  }
}

/** Không gợi ý bật tự log nữa, ở mọi tab và máy của người này (205 AC-14). */
export class DismissAutoLogHint {
  constructor(private readonly deps: Pick<AutoLogScheduleDeps, "schedules" | "unitOfWork" | "clock">) {}

  dismiss(userId: number): void {
    this.deps.unitOfWork.run(() => this.deps.schedules.dismissHint(userId, this.deps.clock.now().toISOString()));
  }
}
