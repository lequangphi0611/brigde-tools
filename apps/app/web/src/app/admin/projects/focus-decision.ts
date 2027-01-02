/** Đích focus đang chờ sau một thao tác ở danh sách board (018): focus ngay khi có chỗ, không cướp focus của người dùng về sau. */
export interface FocusState {
  /** Đã vẽ nút cần focus. */
  readonly found: boolean;
  /** Hàng của đích còn trong danh sách (đích là tiêu đề khối thì `false`). */
  readonly rowExists: boolean;
  /** Lần đọc lại danh sách lỗi: nút của trạng thái mới sẽ không tự hiện. */
  readonly failed: boolean;
  /** Đã từng phải đợi. */
  readonly waited: boolean;
  /** Không phần tử nào đang được focus. */
  readonly focusFree: boolean;
}

export type FocusDecision = "target" | "heading" | "wait" | "drop";

export function focusDecision({ found, rowExists, failed, waited, focusFree }: FocusState): FocusDecision {
  // Đã đợi mà người dùng đang ở chỗ khác: bỏ đích.
  if (waited && !focusFree) return "drop";
  if (found) return "target";
  return rowExists && !failed ? "wait" : "heading";
}
