/** Phiên và định danh người dùng (029, D-4). Thời gian nhận qua tham số (ISO UTC từ Clock). */
export type UserId = number;
export type Role = "admin" | "member";

export interface UserAccount {
  readonly id: UserId;
  readonly username: string;
  readonly usernameKey: string;
  readonly role: Role;
  readonly passwordHash: string;
  readonly createdAt: string;
  readonly passwordChangedAt: string;
  readonly lastLoginAt: string | null;
  /** Buộc đổi mật khẩu ở lần đăng nhập kế tiếp (060): bật khi đặt lại, tắt khi tự đổi mật khẩu. */
  readonly mustChangePassword: boolean;
  /** Khoá tài khoản (033): ISO UTC từ `Clock`; `null` = không khoá. */
  readonly lockedAt: string | null;
  /** GitHub login tự đặt (104, ADR-0049); `null` = dùng username. */
  readonly githubLogin: string | null;
}

export interface Session {
  /** sha256 hex của token; token không bao giờ được lưu. */
  readonly tokenHash: string;
  readonly userId: UserId;
  readonly createdAt: string;
  readonly expiresAt: string;
}

/** Hạn tuyệt đối 30 ngày, không gia hạn trượt. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function sessionExpiresAt(createdAtIso: string): string {
  return new Date(new Date(createdAtIso).getTime() + SESSION_TTL_MS).toISOString();
}

/** Hết hạn khi `now >= expiresAt`. */
export function isSessionExpired(expiresAtIso: string, nowIso: string): boolean {
  return new Date(nowIso).getTime() >= new Date(expiresAtIso).getTime();
}

/** Người xem (ADR-0029) của tài khoản; không bao giờ trùng "local". */
export function viewerIdOf(userId: UserId): string {
  return `user:${userId}`;
}
