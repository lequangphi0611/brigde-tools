import type { ToastErrorCode, ToastKind } from "./toast-kind.ts";

export type ToastStatus = "pending" | "sending" | "sent" | "failed";

/** Bằng chứng "đã báo" (ADR-0016): mỗi `(issueId, kind)` tối đa một bản ghi, gửi tối đa một lần. */
export interface ToastRecord {
  readonly id: number;
  readonly projectId: string;
  readonly issueId: string;
  readonly kind: ToastKind;
  readonly status: ToastStatus;
  readonly lastError: ToastErrorCode | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}
