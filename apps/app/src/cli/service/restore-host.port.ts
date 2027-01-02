/** Port: những gì cần biết về máy mới lúc khôi phục (180). */
export interface RestoreHost {
  /** File chạy được đầu tiên tên `name` trong các thư mục; `null` = không có. */
  findExecutable(name: string, dirs: readonly string[]): string | null;
  /** `gh` đã đăng nhập vào `host` chưa, không tính biến token của phiên (app nền không nhận được). */
  ghLoggedIn(host: string): Promise<boolean>;
  hostName(): string;
}
