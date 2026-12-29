import type { VnDate } from "../../../shared/vn-date.ts";
import type { AppError, ErrorDay, ErrorEvent } from "../domain/app-error.ts";

/** Sổ lỗi của app (221, ADR-0086). Đồng bộ (SQLite). Các phương thức ghi gọi trong `UnitOfWork.run`. */
export interface ErrorLogRepository {
  /** Nối các lần lặp vào dòng chi tiết gần nhất của đúng lỗi này, cùng ngày và có lần cuối từ `since` trở đi. Không có dòng nào → `false`. */
  extendEvent(event: ErrorEvent, since: string): boolean;
  /** Thêm một dòng chi tiết. */
  addEvent(event: ErrorEvent): void;
  /** Số dòng chi tiết của một người (`null` = việc nền) trong ngày. */
  countEvents(day: VnDate, userId: number | null): number;
  /** Cộng số lỗi của ngày. */
  addCount(day: VnDate, error: AppError, count: number): void;
  /** Xoá dòng chi tiết có ngày trước `eventDay`, số đếm có ngày trước `countDay`. */
  deleteBefore(eventDay: VnDate, countDay: VnDate): void;
  /** Dòng chi tiết từ ngày `from` trở đi, lần cuối mới nhất trước. */
  eventsSince(from: VnDate): ErrorEvent[];
  /** Số lỗi từ ngày `from` trở đi: ngày mới trước, trong ngày theo người, tool, loại, mã. */
  daysSince(from: VnDate): ErrorDay[];
}
