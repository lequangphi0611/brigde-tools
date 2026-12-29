import { addDays, dayLabel } from "../day/index.ts";
import type { MoveFailure } from "./api.ts";
import { copy } from "./chat-copy.ts";

/**
 * Logic thuần của việc chuyển dòng nháp sang ngày khác (203), dùng chung cho hộp log và bảng nháp. "Hôm nay" luôn là `today` của server.
 */

const t = copy.move;

/** Trần ngày của một lần `GET /log-batch/preview`. */
export const MAX_PREVIEW_DAYS = 31;
/** Ô chọn ngày nhận từ hôm nay lùi 30 ngày (cùng cửa sổ với "Log đi" và "Còn nháp chưa log"). */
const PICKABLE_BACK_DAYS = 30;

export type RelativeDay = "today" | "yesterday";

export function relativeDayOf(date: string, today: string): RelativeDay | null {
  return date === today ? "today" : date === addDays(today, -1) ? "yesterday" : null;
}

/** `DD/MM` và `DD/MM/YYYY` từ `YYYY-MM-DD`. */
export const shortDate = (date: string): string => `${date.slice(8)}/${date.slice(5, 7)}`;
const fullDate = (date: string): string => `${shortDate(date)}/${date.slice(0, 4)}`;

/** Tên ngày giữa câu: "hôm nay, 29/12", "hôm qua, 28/12", còn lại "Thứ Năm, 24/12/2026". */
export function dayName(date: string, today: string): string {
  const relative = relativeDayOf(date, today);
  return relative === null ? dayLabel(date) : `${t.relativeLower[relative]}, ${shortDate(date)}`;
}

/** Chữ nút đích: "Hôm qua, 28/12", "Hôm nay, 29/12". */
export const targetLabel = (day: RelativeDay, today: string): string => `${t.relative[day]}, ${shortDate(day === "today" ? today : addDays(today, -1))}`;

export type PickedDateView =
  | { readonly kind: "empty"; readonly min: string; readonly text: string }
  | { readonly kind: "error"; readonly min: string; readonly text: string }
  | { readonly kind: "ok"; readonly min: string; readonly text: string; readonly date: string };

export function pickedDateView(value: string, from: string, today: string): PickedDateView {
  const min = addDays(today, -PICKABLE_BACK_DAYS);
  if (value === "") return { kind: "empty", min, text: t.dateHint(fullDate(min)) };
  if (value < min || value > today) return { kind: "error", min, text: t.dateOutside(fullDate(min), fullDate(today)) };
  if (value === from) return { kind: "error", min, text: t.dateSame };
  return { kind: "ok", min, date: value, text: t.datePicked(dayLabel(value)) };
}

/**
 * Ngày gửi cho lần kiểm sau khi chuyển: các ngày đang có cộng ngày đích. Quá 31 thì bỏ ngày nguồn đã hết dòng; vẫn quá thì ngày đích ở
 * ngoài hộp (`outside`).
 */
export function recheckDates(days: readonly string[], to: string, sourceEmptied: boolean, from: string): { readonly dates: readonly string[]; readonly outside: boolean } {
  const all = [...new Set([...days, to])];
  if (all.length <= MAX_PREVIEW_DAYS) return { dates: all.sort(), outside: false };
  const trimmed = sourceEmptied ? all.filter((d) => d !== from) : all;
  if (trimmed.length <= MAX_PREVIEW_DAYS) return { dates: trimmed.sort(), outside: false };
  return { dates: [...days].sort(), outside: true };
}

export function moveAsk(selected: number, total: number): string {
  if (selected === 0) return t.askNone;
  return selected === total ? t.askAll(total) : t.askSome(selected);
}

export const allState = (selected: number, total: number): { readonly checked: boolean; readonly indeterminate: boolean } => ({
  checked: total > 0 && selected === total,
  indeterminate: selected > 0 && selected < total,
});

/** AC-10: nhắc khi có dòng đang tick mà có thể đã có trên Jira; `jiraDates` = các ngày của worklog đó. */
export function jiraNoteView(
  lines: ReadonlyArray<{ readonly entryId: number; readonly ticket: string; readonly jiraDates: readonly string[] }>,
  selected: ReadonlySet<number>,
): { readonly title: string; readonly body: string } | null {
  const warned = lines.filter((l) => l.jiraDates.length > 0 && selected.has(l.entryId));
  if (warned.length === 0) return null;
  const tickets = [...new Set(warned.map((l) => l.ticket))].join(", ");
  const dates = [...new Set(warned.flatMap((l) => l.jiraDates).sort().reverse().map(shortDate))].join(", ");
  return { title: t.jiraTitle(dates), body: t.jiraBody(tickets, dates) };
}

/** "Hôm nay" mới nhất server đã trả: bản đọc cũ (tab mở qua nửa đêm) không được thắng. */
export function latestDay(...days: ReadonlyArray<string | null | undefined>): string | null {
  return days.reduce<string | null>((max, d) => (d != null && (max === null || d > max) ? d : max), null);
}

/**
 * "Hôm nay" của màn chuyển ở bảng. `today` của form gốc chỉ dùng khi bản đọc nháp không có: lần đọc mới đã thay nó, kể cả khi đồng hồ
 * server lùi.
 */
export function moveTodayOf(input: { readonly read: string | null | undefined; readonly reminder: string | null | undefined; readonly base: string | null | undefined }): string | null {
  return latestDay(input.read ?? input.base, input.reminder);
}

/** Bảng bị `draft_changed` mà không đọc lại được danh sách: không nói là bản mới nhất, coi như mất trả lời. */
export function boardRefusal(failure: MoveFailure, rereadFailed: boolean): MoveFailure {
  return failure.error === "draft_changed" && rereadFailed ? { error: "app_error" } : failure;
}

/** Lần bấm thứ hai trở đi của một cú bấm đúp (bàn phím: `detail` = 0). */
export const isRepeatClick = (detail: number): boolean => detail > 1;

/**
 * Ngày đích có được chọn để log sau khi chuyển không: cả ngày thì có (chỉ sửa ngày rồi log tiếp); vài dòng thì không tự chọn,
 * ngày đã có trong hộp giữ nguyên lựa chọn đang có (user 2026-12-29).
 */
export const targetSelected = (whole: boolean, inBox: boolean, current: boolean): boolean => whole || (inBox && current);

/** Dòng vừa chuyển và dòng có sẵn đang nằm ở ngày đích theo lần kiểm mới nhất; `null` = không dòng nào vừa chuyển ở đó (mất trả lời mà chưa chuyển). */
export function joinedView(
  lines: ReadonlyArray<{ readonly entryId: number; readonly date: string }>,
  to: string,
  movedIds: readonly number[],
): { readonly date: string; readonly existing: number; readonly moved: number } | null {
  const there = lines.filter((l) => l.date === to);
  const moved = there.filter((l) => movedIds.includes(l.entryId)).length;
  return moved === 0 ? null : { date: to, existing: there.length - moved, moved };
}

/** Thông báo trong hộp sau khi chuyển; `title` chỉ có khi ngày đích không vào được hộp. */
export function movedInBoxView(moved: { readonly count: number; readonly to: string; readonly outside: boolean }, today: string): { readonly title: string | null; readonly body: string } {
  const name = dayName(moved.to, today);
  return moved.outside ? { title: t.movedOutsideTitle(moved.count, name), body: t.movedOutsideBody } : { title: null, body: t.movedInBox(moved.count, name) };
}

export type MovePlace = "box" | "board";

export interface MoveNoticeView {
  readonly error: MoveFailure["error"];
  readonly variant: "warning" | "error";
  readonly title: string;
  readonly body: string;
}

export function moveFailureView(failure: MoveFailure, place: MovePlace, to: string, today: string): MoveNoticeView {
  const n = t.notice;
  const view = (title: string, body: string, variant: "warning" | "error" = "warning"): MoveNoticeView => ({ error: failure.error, variant, title, body });
  switch (failure.error) {
    case "draft_changed":
      return place === "box" ? view(n.staleBox.title, n.staleBox.body) : view(n.notMoved, n.staleBoard);
    case "too_many_entries": {
      const name = dayName(to, today);
      return view(n.notMoved, n.tooMany(name.charAt(0).toUpperCase() + name.slice(1), failure.max));
    }
    case "batch_in_progress":
      return view(n.notMoved, n.inProgress);
    case "app_error":
      return place === "box" ? view(n.lostBox.title, n.lostBox.body, "error") : view(n.lostBoard.title, n.lostBoard.body, "error");
  }
}

export type MoveLockReason = "draft_dirty" | "chat_pending";

/** Nút "Chuyển ngày" của bảng: chỉ khi nháp đã lưu có dòng; khoá khi còn thay đổi chưa lưu hoặc đang chờ AI (AC-9). */
export function boardMoveView(input: { readonly savedEntries: number; readonly dirty: boolean; readonly chatPending: boolean }): { readonly shown: boolean; readonly hint: MoveLockReason | null } {
  if (input.savedEntries === 0) return { shown: false, hint: null };
  return { shown: true, hint: input.dirty ? "draft_dirty" : input.chatPending ? "chat_pending" : null };
}
