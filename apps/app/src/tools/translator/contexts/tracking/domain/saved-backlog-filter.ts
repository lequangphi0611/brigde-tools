import { normalizeClaimableStatuses } from "./claimable-status.ts";

/**
 * Bộ lọc Backlog đã lưu (135): bộ lọc mà người xem chọn làm mặc định cho một board (bảng `backlog_filter`, theo người xem và board).
 * Mở Backlog không có bộ lọc trên URL thì dùng bộ lọc này. Không gồm từ khoá tìm. Hàm thuần.
 */
export interface SavedBacklogFilter {
  readonly state: "open" | "closed" | "all";
  /** Tên option Status (một trong các tên, như chip Status 134). */
  readonly statuses: readonly string[];
  /** Tên label (issue có đủ mọi label, 135). */
  readonly labels: readonly string[];
  /** Chỉ issue chưa assign ai (134). */
  readonly unassigned: boolean;
  /** Chế độ "Việc có thể nhận" (134). */
  readonly claimable: boolean;
}

/** Số tên tối đa trong `statuses` / `labels` (route kiểm trước), như tập Status có thể nhận (134). */
export const MAX_FILTER_NAMES = 50;
/** Độ dài tối đa một tên Status / label (đơn vị UTF-16, route kiểm trước). */
export const MAX_FILTER_NAME_LENGTH = 100;

/**
 * Chuẩn hoá: tên cắt khoảng trắng hai đầu, bỏ rỗng, bỏ trùng (so đúng chữ), giữ thứ tự. Bộ lọc mặc định (Mở, không Status, không label,
 * không "Chưa assign ai", không "Việc có thể nhận") → `null` (= không lưu).
 */
export function normalizeSavedBacklogFilter(raw: SavedBacklogFilter | null): SavedBacklogFilter | null {
  if (raw === null) return null;
  const filter: SavedBacklogFilter = {
    state: raw.state,
    statuses: normalizeClaimableStatuses(raw.statuses),
    labels: normalizeClaimableStatuses(raw.labels),
    unassigned: raw.unassigned,
    claimable: raw.claimable,
  };
  return isDefaultBacklogFilter(filter) ? null : filter;
}

/** Bộ lọc mặc định của Backlog: Mở, không chip nào bật. */
export function isDefaultBacklogFilter(f: SavedBacklogFilter): boolean {
  return f.state === "open" && f.statuses.length === 0 && f.labels.length === 0 && !f.unassigned && !f.claimable;
}
