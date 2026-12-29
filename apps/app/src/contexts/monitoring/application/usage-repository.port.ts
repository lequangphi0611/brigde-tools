import type { VnDate } from "../../../shared/vn-date.ts";
import type { UsageDay, UsagePeak, Use } from "../domain/usage.ts";

/** Số đếm lượt dùng (220, ADR-0086). Đồng bộ (SQLite). Các phương thức ghi gọi trong `UnitOfWork.run`. */
export interface UsageRepository {
  /** Cộng một lượt vào hàng (ngày, người, tool); chưa có hàng thì tạo. */
  addUse(day: VnDate, use: Use): void;
  /** Ghi số cùng lúc cao nhất của ngày. Chỉ tăng: không lớn hơn số đang có thì giữ nguyên cả số lẫn giờ. */
  raisePeak(peak: UsagePeak): void;
  /** Xoá mọi số có ngày trước `day`. */
  deleteBefore(day: VnDate): void;
  /** Số đếm từ ngày `from` trở đi: ngày mới trước, trong ngày theo người rồi tool. */
  daysSince(from: VnDate): UsageDay[];
  /** Số cao nhất từng ngày từ ngày `from` trở đi, ngày mới trước. Ngày không ai dùng thì không có. */
  peaksSince(from: VnDate): UsagePeak[];
}
