import type { MessageDto } from "./api.ts";

/** Số id tối đa của một lần `PUT /api/messages/seen` (223). */
export const SEEN_CHUNK = 200;

/** Danh sách của `GET /api/messages` tới mức này thì có thể đã bị cắt. */
export const RECENT_LIMIT = 100;

/** Nút "Đã hiểu" khoá thêm chừng này sau khi thanh đổi sang tin khác, để không bấm nhầm tin chưa đọc. */
export const SWITCH_LOCK_MS = 600;

/** Thanh ngang: một tin một lúc (tin đầu danh sách, mới nhất) và số tin quan trọng còn lại. */
export function barOf(important: readonly MessageDto[]): { readonly message: MessageDto; readonly others: number } | null {
  const [message] = important;
  return message === undefined ? null : { message, others: important.length - 1 };
}

/** Id tin Thông tin chưa đọc mà trang chưa gửi `seen`. */
export function unseenInfoIds(messages: readonly MessageDto[], sent: ReadonlySet<number>): number[] {
  return messages.filter((m) => m.level === "info" && !m.read && !sent.has(m.id)).map((m) => m.id);
}

export function seenChunks(ids: readonly number[]): number[][] {
  const chunks: number[][] = [];
  for (let at = 0; at < ids.length; at += SEEN_CHUNK) chunks.push(ids.slice(at, at + SEEN_CHUNK));
  return chunks;
}

/** Tập id mang nhãn "Mới" suốt lần xem: thêm tin Thông tin chưa đọc vừa thấy; không có gì thêm thì giữ nguyên tham chiếu. */
export function newIdsAfter(current: ReadonlySet<number>, messages: readonly MessageDto[]): ReadonlySet<number> {
  const added = unseenInfoIds(messages, current);
  return added.length === 0 ? current : new Set([...current, ...added]);
}

/** `settled` là tin mà nút đang mở khoá; `current` là tin đang hiện. */
export function switchLocked(settled: number | null, current: number | null): boolean {
  return settled !== null && current !== null && settled !== current;
}

export function unreadDescription(count: number): string {
  return `${count} tin nhắn chưa đọc`;
}
