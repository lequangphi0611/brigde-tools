import type { NavBadge } from "../../../../shared/router/tool-definition.ts";
import type { ShortDays, WorklogReminder } from "./api.ts";
import { copy } from "./reminder-copy.ts";

/** Chu kỳ hỏi lại `GET /reminder` (092 D-8): kể cả khi tab ẩn, để mốc nhắc và thông báo kịp giờ. Endpoint chỉ đọc bộ nhớ server. */
export const REMINDER_POLL_MS = 60_000;
/** Nhịp luân phiên tiêu đề khi tab ẩn (D-8). */
export const TITLE_BLINK_MS = 1500;
export const SHORT_DAYS_BADGE_TEST_ID = "worklog-short-days-badge";

/** "YYYY-MM-DD" → "DD/MM/YYYY" (tính trên chuỗi server trả, không dùng múi giờ trình duyệt). */
export function ddmmyyyy(date: string): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
}

/** Số ngày thiếu cần nhắc: chỉ khi bản đếm `ok`; mọi trạng thái khác (đang đếm, lỗi, chưa kết nối) là 0 (không badge, không câu số ngày). */
export function shortDayCountOf(shortDays: ShortDays | undefined): number {
  return shortDays?.state === "ok" ? shortDays.count : 0;
}

/** Badge trên mục "Worklog theo ngày" (D-8): `ok` và ≥ 1 ngày thiếu; testid không bắt đầu `nav-worklog-` (danh sách nav đã khoá không đổi). */
export function shortDaysBadge(reminder: WorklogReminder | undefined): NavBadge | null {
  const shortDays = reminder?.shortDays;
  if (shortDays?.state !== "ok" || shortDays.count < 1 || shortDays.from === null) return null;
  return { count: shortDays.count, description: copy.badgeDescription(shortDays.count, ddmmyyyy(shortDays.from)), testId: SHORT_DAYS_BADGE_TEST_ID };
}

/**
 * Tiêu đề tab (D-8): không có ngày thiếu → tiêu đề gốc; có → "(N) <gốc>", và khi tab ẩn luân phiên với "(N) Thiếu log"
 * (`alternate` = nửa nhịp "Thiếu log").
 */
export function tabTitleOf(original: string, count: number, alternate: boolean): string {
  if (count < 1) return original;
  return alternate ? `(${count}) ${copy.titleShort}` : `(${count}) ${original}`;
}
