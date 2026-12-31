import type { ToldMessage } from "../domain/told.ts";

/**
 * Port: tin admin đã gửi về một sự cố hay một lỗi (234). Composition root cài bằng kho tin nhắn (context không import Tin nhắn, luật L20).
 * Đồng bộ (SQLite), chỉ đọc, gọi được trong `UnitOfWork.run`.
 */
export interface ToldLog {
  /** Gửi từ `since` (ISO UTC), mới nhất trước; không có tin đã thu hồi. */
  since(since: string): readonly ToldMessage[];
}
