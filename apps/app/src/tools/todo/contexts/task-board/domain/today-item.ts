import type { VnDate } from "../../../../../shared/vn-date.ts";
import type { ItemRef } from "./item-ref.ts";

/** Số mục Hôm nay tối đa mỗi người mỗi ngày (147); chỉ đếm mục có việc còn trên bảng, xét khi đưa vào mục mới. */
export const MAX_TODAY_ITEMS = 20;

/**
 * Một việc được chọn cho một ngày giờ VN (147). Chỉ là tham chiếu: tên và trạng thái xong đọc từ việc. Bỏ khỏi Hôm nay chỉ đặt
 * `removedAt`, không xoá.
 */
export interface TodayItem {
  readonly day: VnDate;
  readonly ref: ItemRef;
  /** Chỗ đứng trong ngày, xếp theo `position`. */
  readonly position: number;
  /** Lúc chọn lần đầu (ISO UTC); đưa lại không đổi. */
  readonly chosenAt: string;
  readonly removedAt: string | null;
}

export const todayLimitReached = (count: number): boolean => count >= MAX_TODAY_ITEMS;
