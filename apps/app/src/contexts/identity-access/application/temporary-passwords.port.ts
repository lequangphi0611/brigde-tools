/** Port: mật khẩu tạm khi đặt lại (060, D-1). Hệ thống sinh, người chạy không nhập. */
export interface TemporaryPasswords {
  /** Mật khẩu tạm mới dạng `xxxx-xxxx-xxxx-xxxx` (bảng 31 ký tự dễ đọc). */
  generate(): string;
}
