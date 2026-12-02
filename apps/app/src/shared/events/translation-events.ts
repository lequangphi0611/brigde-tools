import type { ContentChangeReason } from "./tracking-events.ts";

/** Vì sao một mục nằm trong job: lý do nội dung đổi, hoặc `requested` (người dùng bấm Dịch ngay, 011; không toast). */
export type JobItemReason = ContentChangeReason | "requested";

/**
 * Event của context Translation (ADR-0011, ADR-0012). Một event mỗi job (mỗi issue); chỉ chứa ID và `reason`,
 * không chứa text, để bên nghe (toast 007) chọn thông báo mà không phải đọc bảng của Translation.
 */
export interface TranslationReady {
  readonly type: "TranslationReady";
  readonly projectId: string;
  readonly issueId: string;
  readonly contents: ReadonlyArray<{ readonly contentId: string; readonly reason: JobItemReason }>;
  readonly occurredAt: string;
}

export type TranslationEvent = TranslationReady;
