/** Trang phiên: phiên hết hạn và đăng xuất đẩy về đây, giữ lại cũng không lưu được nữa nên không hỏi. */
const SESSION_PATHS: ReadonlySet<string> = new Set(["/login", "/setup"]);
/** Đổi địa chỉ do app tự làm; phần còn lại (`BACK`, `FORWARD`, `GO`) là người dùng đi trong lịch sử trình duyệt. */
const APP_ACTIONS: ReadonlySet<LeaveAction> = new Set<LeaveAction>(["PUSH", "REPLACE"]);

export type LeaveAction = "PUSH" | "REPLACE" | "BACK" | "FORWARD" | "GO";

export interface LeaveLocation {
  readonly pathname: string;
  /** Tham số `?…` đã parse. */
  readonly search: unknown;
}

export interface LeaveAttempt {
  readonly dirty: boolean;
  readonly action: LeaveAction;
  readonly from: LeaveLocation;
  readonly to: LeaveLocation;
}

/**
 * Hỏi trước khi rời (190 B2): còn thay đổi chưa lưu và đi sang đường dẫn khác. App tự đổi `?…` của cùng trang thì không hỏi;
 * back/forward đổi `?…` thì hỏi, vì trang nạp dữ liệu khác và thay đổi sẽ mất (191 B3).
 */
export function shouldBlockLeave({ dirty, action, from, to }: LeaveAttempt): boolean {
  if (!dirty || SESSION_PATHS.has(to.pathname)) return false;
  if (from.pathname !== to.pathname) return true;
  return !APP_ACTIONS.has(action) && JSON.stringify(from.search) !== JSON.stringify(to.search);
}
