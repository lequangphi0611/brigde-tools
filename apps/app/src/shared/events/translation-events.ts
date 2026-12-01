import type { ContentChangeReason } from "./tracking-events.ts";

/**
 * Event của context Translation (ADR-0011, ADR-0012). Một event mỗi job (mỗi issue); chỉ chứa ID và `reason`,
 * không chứa text, để bên nghe (toast 007) chọn thông báo mà không phải đọc bảng của Translation.
 */
export interface TranslationReady {
  readonly type: "TranslationReady";
  readonly projectId: string;
  readonly issueId: string;
  readonly contents: ReadonlyArray<{ readonly contentId: string; readonly reason: ContentChangeReason }>;
  readonly occurredAt: string;
}

export type TranslationEvent = TranslationReady;
