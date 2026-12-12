import type { VnDate } from "../domain/vn-date.ts";

/**
 * Ngày nghỉ theo người (`DayOff`, 091 D-4). Đồng bộ (SQLite). Chỉ dữ liệu của `userId` được truyền vào: người gọi luôn là người dùng
 * hiện tại. Gọi ngoài hoặc trong transaction đều được (mỗi lệnh là một câu SQL).
 */
export interface DayOffRepository {
  /** Ngày nghỉ của người này trong `[from, to]` (gồm cả hai đầu), tăng dần. Không có → `[]`. */
  listBetween(userId: number, from: VnDate, to: VnDate): VnDate[];
  /** Đánh dấu nghỉ. Idempotent: ngày đã nghỉ giữ nguyên (`createdAt` cũ), không lỗi. `at`: ISO UTC từ `Clock`. */
  mark(userId: number, date: VnDate, at: string): void;
  /** Bỏ đánh dấu. Idempotent: ngày chưa nghỉ → không làm gì, không lỗi. */
  unmark(userId: number, date: VnDate): void;
}
