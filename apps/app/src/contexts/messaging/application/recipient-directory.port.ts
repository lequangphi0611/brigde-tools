import type { Person } from "../domain/recipients.ts";

/**
 * Port: mọi tài khoản kèm quyền tool lúc này (223). Composition root cài bằng Identity & Access (context không import Identity).
 * Đồng bộ (SQLite), chỉ đọc, gọi được trong `UnitOfWork.run`.
 */
export interface RecipientDirectory {
  /** Theo `userId` tăng dần, kể cả tài khoản đang khoá. */
  list(): readonly Person[];
}
