import type { ViewerId } from "../../../../../shared/viewer.ts";

/**
 * Port (120a, ADR-0056 QĐ 6): mốc đã xem màn project của từng người xem. Mục hoạt động của người khác sau mốc là "mới" (huy hiệu
 * mục nav "Project" của khu Quản trị). Đồng bộ (`node:sqlite`).
 */
export interface ProjectActivitySeen {
  /** Mốc đã lưu của người xem (ISO UTC); `null` khi chưa xem lần nào. */
  get(viewer: ViewerId): string | null;
  /** Đặt mốc chỉ tiến: lưu `max(cũ, upTo)` (so theo thời điểm); trả mốc sau khi ghi. `upTo` ISO UTC, người gọi đã kiểm `≤ now`. */
  advance(viewer: ViewerId, upTo: string): string;
}
