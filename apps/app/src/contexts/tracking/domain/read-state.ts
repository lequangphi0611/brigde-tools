import type { JobItemReason } from "../../../tools/translator/shared/events/translation-events.ts";

/**
 * Trạng thái đã đọc / chưa đọc của một `Issue` (006b, tracking.md). Thuần: thời gian nhận qua tham số.
 * `unread ⇔ unreadSince !== null`. Issue có sẵn trước migration 0008 là đã đọc (cả hai trường null).
 */
export interface IssueReadState {
  readonly unreadSince: string | null;
  /** Thời điểm `TranslationReady` gần nhất được tính là bản dịch mới. */
  readonly lastTranslatedAt: string | null;
}

export const READ_STATE_READ: IssueReadState = { unreadSince: null, lastTranslatedAt: null };

export const isUnread = (s: IssueReadState): boolean => s.unreadSince !== null;

/** Mọi lý do hiện có đều tính là "bản dịch mới" (kể cả `requested`, 006b Câu 2). Tách hàm để đổi quy tắc một chỗ. */
export function countsAsNewTranslation(reason: JobItemReason): boolean {
  return reason === "new_issue" || reason === "new_comment" || reason === "edited" || reason === "requested";
}

/** Bản dịch mới: đặt `lastTranslatedAt`, giữ `unreadSince` cũ nếu đã chưa đọc. */
export function onTranslationReady(
  state: IssueReadState,
  event: { readonly contents: ReadonlyArray<{ readonly reason: JobItemReason }>; readonly occurredAt: string },
): IssueReadState {
  if (!event.contents.some((c) => countsAsNewTranslation(c.reason))) return state;
  return { lastTranslatedAt: event.occurredAt, unreadSince: state.unreadSince ?? event.occurredAt };
}

export type MarkReadResult =
  | { readonly changed: true; readonly state: IssueReadState }
  | { readonly changed: false; readonly state: IssueReadState; readonly reason: "newer_translation" | "already_read" };

/** Đã đọc tới mốc `upTo` mà UI đã hiển thị; bản dịch mới hơn `upTo` thì giữ chưa đọc (không nuốt bản dịch đến sau). */
export function markRead(state: IssueReadState, upTo: string | null): MarkReadResult {
  if (state.lastTranslatedAt !== null && (upTo === null || Date.parse(state.lastTranslatedAt) > Date.parse(upTo))) {
    return { changed: false, state, reason: "newer_translation" };
  }
  if (state.unreadSince === null) return { changed: false, state, reason: "already_read" };
  return { changed: true, state: { ...state, unreadSince: null } };
}

export function markUnread(state: IssueReadState, now: string): IssueReadState {
  return { ...state, unreadSince: state.unreadSince ?? now };
}

/** Thời điểm hiện trong chuông. */
export const unreadAt = (s: IssueReadState): string | null => s.lastTranslatedAt ?? s.unreadSince;

/** Issue chưa đọc có bị `markAllRead(upTo)` xoá không (cùng quy tắc với `markRead`). */
export const coveredByUpTo = (s: IssueReadState, upTo: string): boolean => markRead(s, upTo).changed;
