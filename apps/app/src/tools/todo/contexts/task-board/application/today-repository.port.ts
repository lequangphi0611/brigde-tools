import type { VnDate } from "../../../../../shared/vn-date.ts";
import type { ItemRef } from "../domain/item-ref.ts";
import type { TodayItem } from "../domain/today-item.ts";

/**
 * Mục Hôm nay của từng người (147). Đồng bộ (SQLite). Mọi phương thức nhận `userId` và chỉ thấy, chỉ ghi hàng của người đó. Không biết gì
 * về việc (không join bảng việc): use case lọc bằng `TaskBoardRepository`. Không hàng nào bị xoá. Kiểm trước rồi ghi thì người gọi bọc
 * trong `UnitOfWork.run`.
 */
export interface TodayRepository {
  /** Mục chưa bỏ ra của một ngày, theo `position`. */
  listItems(userId: number, day: VnDate): TodayItem[];
  /** Ngày lớn nhất trước `day` còn mục chưa bỏ ra; không có thì `null`. */
  latestDayBefore(userId: number, day: VnDate): VnDate | null;
  /** Đứng cuối ngày (sau mọi hàng, kể cả đã bỏ ra). Mục đã bỏ ra thì trở lại, giữ `chosenAt` đầu; mục đang có thì không đổi. */
  choose(userId: number, day: VnDate, ref: ItemRef, chosenAt: string): void;
  /** Đặt `removedAt`; mục không có hoặc đã bỏ ra thì không làm gì. */
  remove(userId: number, day: VnDate, ref: ItemRef, removedAt: string): void;
  /**
   * Đưa mục tới ngay trước mục `before` (`null` = cuối). Dời MỌI hàng của ngày từ chỗ mốc, gồm cả đã bỏ ra, để đưa lại và hoàn tác về
   * đúng chỗ. Người gọi đã kiểm cả mục lẫn mốc đang có trong ngày.
   */
  place(userId: number, day: VnDate, ref: ItemRef, before: ItemRef | null): void;
}
