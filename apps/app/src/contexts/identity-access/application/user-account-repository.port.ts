import type { Role, UserAccount, UserId } from "../domain/session.ts";

export interface NewUserAccount {
  readonly username: string;
  readonly usernameKey: string;
  readonly role: Role;
  readonly passwordHash: string;
  /** ISO UTC từ `Clock`; cũng là `passwordChangedAt` ban đầu. */
  readonly createdAt: string;
}

/** Port: tài khoản (029). Đồng bộ (node:sqlite). Ghi gọi trong `UnitOfWork.run` của use case. */
export interface UserAccountRepository {
  /** Số tài khoản (0 = app ở trạng thái `setup_required`). */
  count(): number;
  /** Thêm tài khoản, trả bản đã có `id`. `usernameKey` trùng thì ném (ràng buộc UNIQUE). */
  add(account: NewUserAccount): UserAccount;
  /** Theo khoá username (chữ thường); `null` khi không có. */
  findByUsernameKey(usernameKey: string): UserAccount | null;
  findById(id: UserId): UserAccount | null;
  /** Ghi `lastLoginAt`. */
  recordLogin(id: UserId, at: string): void;
  /** Đổi chuỗi băm và `passwordChangedAt`; tắt `mustChangePassword`. */
  changePassword(id: UserId, passwordHash: string, at: string): void;
  /** Đặt lại (060): ghi chuỗi băm, `passwordChangedAt = at`, bật `mustChangePassword`. */
  resetPassword(id: UserId, passwordHash: string, at: string): void;
  /** Mọi tài khoản theo `id` tăng dần. */
  list(): UserAccount[];
}
