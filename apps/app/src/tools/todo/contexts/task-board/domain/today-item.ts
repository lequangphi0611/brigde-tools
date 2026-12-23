import type { VnDate } from "../../../../../shared/vn-date.ts";

/** Số mục Hôm nay tối đa mỗi người mỗi ngày (147); chỉ đếm mục có việc còn trên bảng, xét khi đưa vào mục mới. */
export const MAX_TODAY_ITEMS = 20;

/** Tham chiếu {loại, id} của một mục Hôm nay. 147 chỉ có `task`; 149 thêm `issue` (id chuỗi). */
export interface TodayItemRef {
  readonly kind: "task";
  readonly id: number;
}

/**
 * Một việc được chọn cho một ngày giờ VN (147). Chỉ là tham chiếu: tên và trạng thái xong đọc từ việc. Bỏ khỏi Hôm nay chỉ đặt
 * `removedAt`, không xoá.
 */
export interface TodayItem {
  readonly day: VnDate;
  readonly ref: TodayItemRef;
  /** Chỗ đứng trong ngày, xếp theo `position`. */
  readonly position: number;
  /** Lúc chọn lần đầu (ISO UTC); đưa lại không đổi. */
  readonly chosenAt: string;
  readonly removedAt: string | null;
}

export const sameRef = (a: TodayItemRef, b: TodayItemRef): boolean => a.kind === b.kind && a.id === b.id;

export const todayLimitReached = (count: number): boolean => count >= MAX_TODAY_ITEMS;
