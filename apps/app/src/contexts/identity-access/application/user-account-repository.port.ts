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
  /** Khoá (033): ghi `lockedAt = at`. Gọi trong `UnitOfWork.run`; người gọi đã kiểm trạng thái. */
  lock(id: UserId, at: string): void;
  /** Mở khoá (033): `lockedAt = null`. */
  unlock(id: UserId): void;
  /** Đổi username (033): `usernameKey` trùng tài khoản khác thì ném (ràng buộc UNIQUE). */
  changeUsername(id: UserId, username: string, usernameKey: string): void;
  /** GitHub login tự đặt (104): `null` = dùng username. Gọi trong `UnitOfWork.run`; người gọi đã kiểm cú pháp. */
  setGitHubLogin(id: UserId, githubLogin: string | null): void;
  /** Đổi vai trò (062): chỉ ghi `role`. Gọi trong `UnitOfWork.run`; người gọi đã kiểm luật. */
  changeRole(id: UserId, role: Role): void;
  /** Số admin chưa khoá (062): `role = admin` và `lockedAt = null`. Đọc trong cùng `UnitOfWork` với bước hạ/khoá. */
  countUnlockedAdmins(): number;
  /** Mọi tài khoản theo `id` tăng dần. */
  list(): UserAccount[];
}
