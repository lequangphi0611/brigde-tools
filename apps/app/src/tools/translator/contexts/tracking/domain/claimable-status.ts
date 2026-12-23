/**
 * Status "có thể nhận" (134): tập tên option Status mà người xem coi là việc có thể nhận trên một board. Hàm thuần.
 * Lưu theo người xem và board (bảng `claimable_status`); nút "Việc có thể nhận" của Backlog = đang mở + chưa assign ai + Status thuộc tập.
 */

/** Số Status tối đa trong một tập (route kiểm trước). */
export const MAX_CLAIMABLE_STATUSES = 50;
/** Độ dài tối đa của một tên Status (đơn vị UTF-16, route kiểm trước). */
export const MAX_STATUS_NAME_LENGTH = 100;

/** Cắt khoảng trắng hai đầu, bỏ chuỗi rỗng, bỏ trùng (so đúng chữ), giữ thứ tự xuất hiện đầu tiên. */
export function normalizeClaimableStatuses(raw: readonly string[]): string[] {
  const out: string[] = [];
  for (const s of raw) {
    const name = s.trim();
    if (name !== "" && !out.includes(name)) out.push(name);
  }
  return out;
}
