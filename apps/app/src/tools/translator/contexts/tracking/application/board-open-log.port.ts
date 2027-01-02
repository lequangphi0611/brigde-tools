import type { VnDate } from "../../../../../shared/vn-date.ts";

/**
 * Port (228, ADR-0086): board nào có người mở trong ngày VN nào. Không biết ai mở, mở mấy lần hay lúc mấy giờ. Đồng bộ (`node:sqlite`); phương thức ghi
 * gọi trong `UnitOfWork.run`.
 */
export interface BoardOpenLog {
  /** Đánh dấu board có người mở trong ngày; project phải tồn tại (FK). Trả `true` khi là dấu đầu tiên của board trong ngày. Idempotent. */
  mark(projectId: string, day: VnDate): boolean;
  /** Xoá dấu của mọi ngày trước `day`. */
  deleteBefore(day: VnDate): void;
  /** Ngày mở cuối của từng board còn dấu, kể cả board đã gỡ. */
  lastOpens(): Map<string, VnDate>;
  /** Ngày cũ nhất còn dấu của bất kỳ board nào: app biết việc mở board từ ngày này. `null` khi chưa có dấu nào. */
  firstDay(): VnDate | null;
}
