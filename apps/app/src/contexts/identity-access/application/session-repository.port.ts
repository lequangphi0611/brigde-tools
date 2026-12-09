import type { Session, UserId } from "../domain/session.ts";

/** Port: phiên (029). Chỉ lưu băm token. Thu hồi = xoá hàng. Đồng bộ (node:sqlite). */
export interface SessionRepository {
  add(session: Session): void;
  /** Chỉ đọc; không kiểm hạn (việc của `ResolveSession`). */
  findByTokenHash(tokenHash: string): Session | null;
  /** Xoá một phiên; không có thì không làm gì. */
  deleteByTokenHash(tokenHash: string): void;
  /** Xoá mọi phiên của tài khoản; trả số phiên đã xoá. */
  deleteAllOfUser(userId: UserId): number;
  /** Số phiên còn hạn (`expiresAt > now`) theo tài khoản; tài khoản không có phiên thì vắng mặt. */
  countActiveByUser(now: string): Map<UserId, number>;
  /** Xoá phiên của mọi tài khoản có `expiresAt <= now`; trả số phiên đã xoá. */
  deleteExpired(now: string): number;
}
