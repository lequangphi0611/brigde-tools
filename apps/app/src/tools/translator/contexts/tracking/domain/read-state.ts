import type { JobItemReason } from "../../../shared/events/translation-events.ts";

/** So bằng thời điểm; `null` = −∞. */
const instant = (at: string | null): number => (at === null ? Number.NEGATIVE_INFINITY : Date.parse(at));
const later = (a: string | null, b: string | null): string | null => (instant(a) >= instant(b) ? a : b);

/**
 * Trạng thái đã đọc / chưa đọc của một issue **với một người xem** (006b; 103: tính bằng `readStateFor`, ADR-0048).
 * Thuần: thời gian nhận qua tham số. `unread ⇔ unreadSince !== null`.
 */
export interface IssueReadState {
  readonly unreadSince: string | null;
  /** Thời điểm `TranslationReady` gần nhất được tính là bản dịch mới. */
  readonly lastTranslatedAt: string | null;
  /** 105 (D-3): lần "vừa được assign" chưa thấy của người xem (dấu đọc); `null` = không có. */
  readonly assignedAt: string | null;
}

export const READ_STATE_READ: IssueReadState = { unreadSince: null, lastTranslatedAt: null, assignedAt: null };

export const isUnread = (s: IssueReadState): boolean => s.unreadSince !== null;

/** Mọi lý do đều tính là "bản dịch mới" (kể cả `requested`, 006b Câu 2), trừ dịch bù `catch_up` (018). Tách hàm để đổi quy tắc một chỗ. */
export function countsAsNewTranslation(reason: JobItemReason): boolean {
  return reason === "new_issue" || reason === "new_comment" || reason === "edited" || reason === "requested";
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

/** Thời điểm hiện trong chuông (thứ tự chuông): `max(lastTranslatedAt, assignedAt) ?? unreadSince` (105, D-3). */
export const unreadAt = (s: IssueReadState): string | null => later(s.lastTranslatedAt, s.assignedAt) ?? s.unreadSince;

/**
 * Issue chưa đọc có bị "đánh dấu tất cả đã đọc" tới `upTo` xoá không (cùng quy tắc với `markRead` / `markReadFor`); 105: lần
 * assign tới sau `upTo` (chuông chưa hiện) không bị nuốt.
 */
export const coveredByUpTo = (s: IssueReadState, upTo: string): boolean =>
  markRead(s, upTo).changed && (s.assignedAt === null || instant(s.assignedAt) <= instant(upTo));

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
  /** 105 (D-3): "vừa được assign" lúc này (ghi lúc poll cho người xem đã khớp); khác null = chưa đọc; mở issue xoá. */
  readonly assignedAt: string | null;
}

/** Phần của dấu đọc mà hàm quyết định dùng. */
export type ReadMark = Pick<IssueReadMark, "readUpTo" | "unreadSince" | "assignedAt">;

export const NO_READ_MARK: ReadMark = { readUpTo: null, unreadSince: null, assignedAt: null };

/** Mốc đọc (103): bản dịch có thời điểm ≤ `startedAt` là đã đọc với người xem. `null` = không có mốc. */
export interface ViewerReadStart {
  readonly viewerId: string;
  readonly startedAt: string | null;
}


/**
 * Read state của một người xem (103, D-1): `unreadSince = mark.unreadSince ?? (lastTranslatedAt > max(startedAt, readUpTo) ? lastTranslatedAt : null)`.
 * Bản dịch đúng bằng mốc là đã đọc (so `>`). Không xét tác giả comment (GATE 3 (4)).
 * 105 (D-3): cuối chuỗi `?? mark.assignedAt`; mốc đọc không áp lên `assignedAt`.
 */
export function readStateFor(issue: { readonly lastTranslatedAt: string | null }, mark: ReadMark, startedAt: string | null): IssueReadState {
  const { lastTranslatedAt } = issue;
  const seenUpTo = later(startedAt, mark.readUpTo);
  const fresh = lastTranslatedAt !== null && instant(lastTranslatedAt) > instant(seenUpTo);
  return { lastTranslatedAt, unreadSince: mark.unreadSince ?? (fresh ? lastTranslatedAt : null) ?? mark.assignedAt, assignedAt: mark.assignedAt };
}

export type MarkReadForResult =
  | { readonly changed: true; readonly mark: ReadMark; readonly state: IssueReadState }
  | { readonly changed: false; readonly state: IssueReadState; readonly reason: "newer_translation" | "already_read" };

/** Đánh dấu đã đọc tới `upTo` trên dấu của chính người xem (103): giữ quy tắc 006b của `markRead`; 105: đổi thì xoá cả `assignedAt` (đã thấy lần assign). */
export function markReadFor(state: IssueReadState, mark: ReadMark, upTo: string | null): MarkReadForResult {
  const decided = markRead(state, upTo);
  if (!decided.changed) return decided;
  return {
    changed: true,
    mark: { readUpTo: later(mark.readUpTo, state.lastTranslatedAt), unreadSince: null, assignedAt: null },
    state: { ...decided.state, assignedAt: null },
  };
}

/** Đánh dấu chưa đọc trên dấu của chính người xem (103): `unreadSince ??= now`, giữ `readUpTo` và `assignedAt`. */
export function markUnreadFor(mark: ReadMark, now: string): ReadMark {
  return { readUpTo: mark.readUpTo, unreadSince: mark.unreadSince ?? now, assignedAt: mark.assignedAt };
}

/** 105 (D-3): người xem vừa được assign lúc `at` (lần assign mới nhất thắng); giữ các trường khác của dấu. */
export function markAssignedFor(mark: ReadMark, at: string): ReadMark {
  return { readUpTo: mark.readUpTo, unreadSince: mark.unreadSince, assignedAt: at };
}

/**
 * Bản dịch mới (103): `lastTranslatedAt` mới của issue; không có mục được tính thì giữ nguyên. Không ghi gì theo người.
 * Tăng ngặt theo issue: `occurredAt` ≤ mốc hiện có (cùng mili giây, đồng hồ lùi, đồng hồ đứng yên của e2e) → mốc cũ + 1 ms, để
 * bản dịch mới luôn mới hơn mọi `readUpTo` đã ghi (dấu đọc chỉ ghi tới `lastTranslatedAt` đã có) và là chưa đọc (006b AC-A5).
 * Lần dịch đầu tiên (`current` null) giữ đúng `occurredAt`, nên quy tắc "bằng mốc đọc là đã đọc" không đổi.
 */
export function lastTranslatedAtOnReady(
  current: string | null,
  event: { readonly contents: ReadonlyArray<{ readonly reason: JobItemReason }>; readonly occurredAt: string },
): string | null {
  if (!event.contents.some((c) => countsAsNewTranslation(c.reason))) return current;
  if (current !== null && Date.parse(event.occurredAt) <= Date.parse(current)) return new Date(Date.parse(current) + 1).toISOString();
  return event.occurredAt;
}
