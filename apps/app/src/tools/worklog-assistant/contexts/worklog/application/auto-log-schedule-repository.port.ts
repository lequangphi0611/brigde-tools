import type { AutoLogSchedule } from "../domain/auto-log-schedule.ts";

/** Phần đã lưu về tự log của một người. */
export interface StoredAutoLog {
  /** `null` = chưa lưu giờ nào. */
  readonly schedule: AutoLogSchedule | null;
  readonly everEnabled: boolean;
  readonly hintDismissed: boolean;
  /** (206) Mốc đã xét giờ hẹn tới lúc nào, ISO UTC; `null` = chưa có mốc. */
  readonly checkedUntil: string | null;
}

/**
 * Lịch tự log theo người (205, ADR-0077). Đồng bộ (SQLite). Chỉ dữ liệu của `userId` được truyền vào: người gọi luôn là người dùng hiện tại, hoặc bộ hẹn giờ chạy thay họ (206). `at`:
 * ISO UTC từ `Clock`. Các lệnh ghi gồm nhiều câu SQL: gọi trong một `UnitOfWork.run`.
 */
export interface AutoLogScheduleRepository {
  of(userId: number): StoredAutoLog;
  /** Thay toàn bộ lịch. Lần đầu lưu với `enabled` thì ghi nhận là đã từng bật. */
  save(userId: number, schedule: AutoLogSchedule, at: string): void;
  /** Tắt, giữ nguyên giờ và ngưỡng. Chưa lưu lần nào → không làm gì. */
  turnOff(userId: number, at: string): void;
  /** Không hiện gợi ý bật nữa. Idempotent. */
  dismissHint(userId: number, at: string): void;
  /** (206) Dời mốc đã xét. Chưa lưu gì về tự log → không làm gì. */
  setCheckedUntil(userId: number, at: string): void;
  /** (206) Những người đang bật lịch, id tăng dần. Chỉ cho bộ hẹn giờ, không route nào gọi. */
  enabledUserIds(): number[];
}
