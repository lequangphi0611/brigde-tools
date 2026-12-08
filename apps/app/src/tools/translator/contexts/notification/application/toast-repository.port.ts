import type { ToastErrorCode, ToastKind } from "../domain/toast-kind.ts";
import type { ToastRecord } from "../domain/toast-record.ts";

/**
 * Port của context Notification: bảng "đã báo" (ADR-0016). Đồng bộ (`node:sqlite`); `recordIfAbsent` gọi trong
 * transaction của `TranslationReady`, các phương thức còn lại do `ToastDispatcher` gọi ngoài transaction dịch.
 */
export interface ToastRepository {
  /** Chèn hàng `pending` nếu `(issueId, kind)` chưa có. Trả `true` khi vừa chèn. */
  recordIfAbsent(input: { projectId: string; issueId: string; kind: ToastKind; at: string }): boolean;
  /** Lấy hàng `pending` cũ nhất (`createdAt`, rồi `id`) và chuyển sang `sending`; không có thì `undefined`. */
  claimNextPending(at: string): ToastRecord | undefined;
  markSent(id: number, at: string): void;
  markFailed(id: number, code: ToastErrorCode, at: string): void;
  /** Mọi hàng còn `sending` (process chết giữa lúc gửi) → `failed` `interrupted`. Trả số hàng. */
  failInterrupted(at: string): number;
  countPending(): number;
  get(id: number): ToastRecord | undefined;
}
