import type { SessionRepository } from "./session-repository.port.ts";

/** Đăng xuất = xoá hàng phiên (029, D-7). Idempotent. */
export class LogOut {
  constructor(private readonly sessions: SessionRepository) {}

  logOut(sessionTokenHash: string): void {
    this.sessions.deleteByTokenHash(sessionTokenHash);
  }
}
