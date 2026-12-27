import type { VnDate } from "../../../../../shared/vn-date.ts";
import type { ItemRef } from "../domain/item-ref.ts";
import type { PrioritySignal } from "../domain/priority-signal.ts";

/**
 * Tín hiệu ưu tiên của từng người (150a). Đồng bộ (SQLite). Mọi phương thức nhận `userId` và chỉ thấy, chỉ ghi hàng của người đó. Không
 * biết gì về việc (không join bảng việc): use case lọc bằng `TaskBoardRepository`. Không hàng nào bị xoá. Kiểm trước rồi ghi thì người
 * gọi bọc trong `UnitOfWork.run`.
 */
export interface SignalRepository {
  /** Chưa đặt gì → `null`. Đặt rồi bỏ hết → tín hiệu với mọi giá trị `null`. */
  find(userId: number, ref: ItemRef): PrioritySignal | null;
  /** Tín hiệu còn ít nhất một giá trị. */
  list(userId: number): PrioritySignal[];
  /** Chỉ ghi mốc đánh dấu; hạn không đổi. */
  setImportantAt(userId: number, ref: ItemRef, importantAt: string | null): void;
  /** Chỉ ghi hạn; mốc đánh dấu không đổi. */
  setDue(userId: number, ref: ItemRef, due: VnDate | null): void;
  /** Chỉ ghi mốc Đang làm (195); cờ và hạn không đổi. */
  setDoingAt(userId: number, ref: ItemRef, doingAt: string | null): void;
}
