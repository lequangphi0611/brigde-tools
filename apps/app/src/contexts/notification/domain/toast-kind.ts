import type { TranslationReady } from "../../../tools/translator/shared/events/translation-events.ts";
import type { ToastFailureReason } from "../../../tools/translator/shared/ports/notifier.port.ts";

/** Loại toast; 014 thêm loại khác. */
export type ToastKind = "new_issue";

/** Mã lỗi lưu trong `ToastRecord.lastError` và in ở dòng `[toast] FAIL`. */
export type ToastErrorCode = ToastFailureReason | "content_missing" | "interrupted" | "internal";

/** Có ít nhất một mục `new_issue` thì báo; không xét `contentId`. 007 chỉ báo issue mới. */
export function toastDecision(event: TranslationReady): ToastKind | null {
  return event.contents.some((c) => c.reason === "new_issue") ? "new_issue" : null;
}
