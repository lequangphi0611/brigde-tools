import type { JobItemReason } from "../../../shared/events/translation-events.ts";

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

// ---------------------------------------------------------------------------------------------------------------
// 103 (ADR-0048): read state theo người xem. `Issue.lastTranslatedAt` là sự thật chung; mỗi người xem có dấu đọc
// (theo issue, chỉ ghi khi người đó thao tác) và mốc đọc (một mỗi tài khoản). Chưa đọc được tính lúc đọc.

/** Dấu đọc (103): read state của một người xem với một issue. Vắng hàng = `NO_READ_MARK`. */
export interface IssueReadMark {
  readonly viewerId: string;
  readonly issueId: string;
  /** Đã đọc tới mốc này (bản dịch có thời điểm ≤ mốc là đã đọc). */
  readonly readUpTo: string | null;
  /** Đánh dấu chưa đọc tay (hoặc chép từ state chung lúc nâng cấp); khác null = chưa đọc. */
  readonly unreadSince: string | null;
}

/** Phần của dấu đọc mà hàm quyết định dùng. */
export type ReadMark = Pick<IssueReadMark, "readUpTo" | "unreadSince">;

export const NO_READ_MARK: ReadMark = { readUpTo: null, unreadSince: null };

/** Mốc đọc (103): bản dịch có thời điểm ≤ `startedAt` là đã đọc với người xem. `null` = không có mốc. */
export interface ViewerReadStart {
  readonly viewerId: string;
  readonly startedAt: string | null;
}

/** So bằng thời điểm; `null` = −∞. */
const instant = (at: string | null): number => (at === null ? Number.NEGATIVE_INFINITY : Date.parse(at));
const later = (a: string | null, b: string | null): string | null => (instant(a) >= instant(b) ? a : b);

/**
 * Read state của một người xem (103, D-1): `unreadSince = mark.unreadSince ?? (lastTranslatedAt > max(startedAt, readUpTo) ? lastTranslatedAt : null)`.
 * Bản dịch đúng bằng mốc là đã đọc (so `>`). Không xét tác giả comment (GATE 3 (4)).
 */
export function readStateFor(issue: { readonly lastTranslatedAt: string | null }, mark: ReadMark, startedAt: string | null): IssueReadState {
  const { lastTranslatedAt } = issue;
  const seenUpTo = later(startedAt, mark.readUpTo);
  const fresh = lastTranslatedAt !== null && instant(lastTranslatedAt) > instant(seenUpTo);
  return { lastTranslatedAt, unreadSince: mark.unreadSince ?? (fresh ? lastTranslatedAt : null) };
}

export type MarkReadForResult =
  | { readonly changed: true; readonly mark: ReadMark; readonly state: IssueReadState }
  | { readonly changed: false; readonly state: IssueReadState; readonly reason: "newer_translation" | "already_read" };

/** Đánh dấu đã đọc tới `upTo` trên dấu của chính người xem (103): giữ quy tắc 006b của `markRead`. */
export function markReadFor(state: IssueReadState, mark: ReadMark, upTo: string | null): MarkReadForResult {
  const decided = markRead(state, upTo);
  if (!decided.changed) return decided;
  return { changed: true, mark: { readUpTo: later(mark.readUpTo, state.lastTranslatedAt), unreadSince: null }, state: decided.state };
}

/** Đánh dấu chưa đọc trên dấu của chính người xem (103): `unreadSince ??= now`, giữ `readUpTo`. */
export function markUnreadFor(mark: ReadMark, now: string): ReadMark {
  return { readUpTo: mark.readUpTo, unreadSince: mark.unreadSince ?? now };
}

/** Bản dịch mới (103): `lastTranslatedAt` mới của issue; không có mục được tính thì giữ nguyên. Không ghi gì theo người. */
export function lastTranslatedAtOnReady(
  current: string | null,
  event: { readonly contents: ReadonlyArray<{ readonly reason: JobItemReason }>; readonly occurredAt: string },
): string | null {
  return event.contents.some((c) => countsAsNewTranslation(c.reason)) ? event.occurredAt : current;
}
