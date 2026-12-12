import type { AssistantPayload, ChatMessage, ChatRole, ChatThread } from "../domain/chat-thread.ts";

/**
 * Luồng chat soạn nháp (095 D-6, D-9). Đồng bộ (SQLite). Payload đọc ra chỉ kiểm cấu trúc; JSON hỏng → `StorageError("corrupt")`. Chỉ
 * luồng/tin của `ownerUserId` được truyền vào.
 */
export interface ChatRepository {
  /** Xoá mọi tin (của mọi người) có `createdAt < cutoff` và mọi luồng đã đóng không còn tin. Một lần dọn lười, idempotent. */
  deleteExpired(cutoff: string): void;
  /** Luồng mở (hiện hành) của người này, hoặc `null`. */
  openThread(ownerUserId: number): ChatThread | null;
  /** Tạo luồng mở mới (bên gọi đã kiểm chưa có luồng mở; index duy nhất chặn luồng mở thứ hai). */
  createThread(ownerUserId: number, at: string): ChatThread;
  /** Đóng luồng mở của người này (nếu có). Idempotent. */
  closeOpenThread(ownerUserId: number, at: string): void;
  /** Tin của một luồng, cũ → mới. */
  messagesOf(threadId: number): ChatMessage[];
  /** `limit` tin gần nhất của một luồng, cũ → mới. */
  recentMessagesOf(threadId: number, limit: number): ChatMessage[];
  /** Thêm một tin. `payload` chỉ cho tin AI. */
  appendMessage(threadId: number, message: { readonly role: ChatRole; readonly text: string; readonly payload: AssistantPayload | null }, at: string): ChatMessage;
}
