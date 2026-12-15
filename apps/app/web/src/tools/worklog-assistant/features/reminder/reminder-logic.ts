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

/** Khoá `localStorage` (D-8): mốc đã đóng banner / đã thông báo, giá trị `"<today> <time>"`. */
export const DISMISSED_KEY = "worklog-reminder-dismissed";
export const NOTIFIED_KEY = "worklog-reminder-notified";
/** Chỉ thông báo trong 5 phút sau mốc (theo đồng hồ server): mở app muộn thì chỉ có banner. */
export const NOTIFY_WINDOW_MS = 5 * 60_000;
export const MAX_REMINDER_TIMES = 5;

/** Mốc nhắc của một ngày: `"<today> <time>"` (khác ngày hoặc khác giờ là mốc mới). */
export function reminderKeyOf(today: string, time: string): string {
  return `${today} ${time}`;
}

/** Số ngày thiếu để nói trong banner/thông báo: chỉ khi `ok` và ≥ 1 (chưa kết nối, đang đếm, lỗi → không câu số ngày). */
function shortDaysSentenceCount(shortDays: ShortDays): number | null {
  return shortDays.state === "ok" && shortDays.count >= 1 ? shortDays.count : null;
}

export interface BannerView {
  readonly time: string;
  readonly key: string;
  /** `null`: không có câu "Bạn còn N ngày thiếu giờ.". */
  readonly shortDays: number | null;
}

/** Banner (D-8): có mốc nhắc đã tới hôm nay và mốc đó chưa bị đóng ở trình duyệt này. Không phụ thuộc kết nối Jira. */
export function bannerViewOf(reminder: WorklogReminder | undefined, dismissed: string | null): BannerView | null {
  if (reminder === undefined || reminder.due === null) return null;
  const key = reminderKeyOf(reminder.today, reminder.due.time);
  if (dismissed === key) return null;
  return { time: reminder.due.time, key, shortDays: shortDaysSentenceCount(reminder.shortDays) };
}

export interface ReminderNotification {
  readonly key: string;
  readonly title: string;
  /** Như câu của banner, không link. */
  readonly body: string;
  readonly tag: string;
}

/**
 * Thông báo trình duyệt cần bắn (D-8; quyền và origin kiểm riêng): có mốc đã tới, trong 5 phút sau mốc theo đồng hồ server (`now − due.at`),
 * chưa thông báo mốc này ở trình duyệt này. Không phụ thuộc việc đã đóng banner.
 */
export function notificationOf(reminder: WorklogReminder | undefined, notified: string | null): ReminderNotification | null {
  if (reminder === undefined || reminder.due === null) return null;
  const key = reminderKeyOf(reminder.today, reminder.due.time);
  if (notified === key) return null;
  const late = Date.parse(reminder.now) - Date.parse(reminder.due.at);
  if (!(late >= 0 && late <= NOTIFY_WINDOW_MS)) return null;
  const n = shortDaysSentenceCount(reminder.shortDays);
  const body = n === null ? copy.bannerDue(reminder.due.time) : `${copy.bannerDue(reminder.due.time)} ${copy.bannerShort(n)}`;
  return { key, title: copy.notifyTitle, body, tag: `worklog-reminder-${reminder.today}-${reminder.due.time}` };
}

export type NotifyPermission = "insecure" | "unsupported" | "default" | "granted" | "denied";

/** Tình huống thông báo trình duyệt: origin không an toàn thắng (không đụng API `Notification`), rồi không hỗ trợ, rồi quyền hiện tại. */
export function notifyPermissionOf(env: { readonly secure: boolean; readonly supported: boolean; readonly permission?: string }): NotifyPermission {
  if (!env.secure) return "insecure";
  if (!env.supported) return "unsupported";
  return env.permission === "granted" || env.permission === "denied" ? env.permission : "default";
}

export type SaveTimesError = "invalid_time" | "duplicate_time" | "too_many_times" | "app_error";

/** Câu lỗi lưu giờ nhắc; `duplicate_time` chèn giờ vừa thêm (client biết). */
export function saveErrorText(error: SaveTimesError, addedTime: string | null): string {
  if (error === "duplicate_time") return addedTime === null ? copy.errors.invalid_time : copy.errors.duplicate_time(addedTime);
  return copy.errors[error];
}

export type SettingsState = "loading" | "load_error" | "ready" | "saving" | "error";

/** `data-state` của khối "Nhắc log work". */
export function settingsStateOf(s: { readonly hasData: boolean; readonly loadFailed: boolean; readonly saving: boolean; readonly error: boolean }): SettingsState {
  if (!s.hasData) return s.loadFailed ? "load_error" : "loading";
  if (s.saving) return "saving";
  return s.error ? "error" : "ready";
}

/** Nút "Thêm giờ" bấm được: ô có giá trị, không đang lưu, chưa đủ 5 giờ. Trùng giờ không kiểm ở client (server trả `duplicate_time`). */
export function canAddTime(input: string, count: number, saving: boolean): boolean {
  return input !== "" && !saving && count < MAX_REMINDER_TIMES;
}

/** Danh sách gửi khi thêm (cả danh sách đã lưu + giờ mới; server sắp xếp) và khi xoá. */
export function timesWith(times: readonly string[], added: string): string[] {
  return [...times, added];
}
export function timesWithout(times: readonly string[], removed: string): string[] {
  return times.filter((t) => t !== removed);
}
