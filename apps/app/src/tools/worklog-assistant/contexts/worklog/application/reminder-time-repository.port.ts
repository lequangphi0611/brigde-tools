import type { ReminderTime } from "../domain/reminder-time.ts";

/**
 * Giờ nhắc theo người (`ReminderTime`, 092 D-5). Đồng bộ (SQLite). Chỉ dữ liệu của `userId` được truyền vào: người gọi luôn là người dùng
 * hiện tại. Gọi ngoài hoặc trong transaction đều được.
 */
export interface ReminderTimeRepository {
  /** Giờ nhắc của người này, tăng dần. Không có → `[]`. */
  listOf(userId: number): ReminderTime[];
  /**
   * Thay TOÀN BỘ danh sách của người này bằng `times` (đã kiểm ở domain: hợp lệ, không trùng, ≤ 5) trong một transaction: xoá hết rồi
   * ghi lại, `created_at = at` (ISO UTC từ `Clock`) cho mọi hàng. `times` rỗng → xoá hết. Idempotent.
   */
  replace(userId: number, times: readonly ReminderTime[], at: string): void;
}
