/** Trang phiên: phiên hết hạn và đăng xuất đẩy về đây, giữ lại cũng không lưu được nữa nên không hỏi. */
const SESSION_PATHS: ReadonlySet<string> = new Set(["/login", "/setup"]);

export interface LeaveAttempt {
  readonly dirty: boolean;
  readonly from: string;
  readonly to: string;
}

/** Hỏi trước khi rời (190 B2): còn thay đổi chưa lưu và đi sang đường dẫn khác. Đổi `?…` của cùng trang không hỏi. */
export function shouldBlockLeave({ dirty, from, to }: LeaveAttempt): boolean {
  return dirty && from !== to && !SESSION_PATHS.has(to);
}
