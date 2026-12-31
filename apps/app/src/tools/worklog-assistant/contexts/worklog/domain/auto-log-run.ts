import type { LogBatchStop } from "./log-batch.ts";

/**
 * Lần tự log của nháp một ngày (206, ADR-0077 mục 4, 5): lúc nào thì đợi, bỏ lỡ hay thử lại, và kết quả là gì. Thuần: không I/O, không đồng hồ.
 */

/** Trễ quá mức này so với giờ hẹn thì không log nữa, báo đã lỡ (206 D-2). */
export const AUTO_LOG_CATCH_UP_MS = 24 * 60 * 60_000;
/** Nhận ra giờ hẹn trễ từ mức này thì coi là log muộn vì app không chạy (206 AC-5). Dưới mức này chỉ là nhịp của bộ hẹn giờ. */
export const AUTO_LOG_LATE_MS = 10 * 60_000;
/** Nháp phải yên chừng này kể từ lần lưu cuối thì mới log (206 D-3). */
export const AUTO_LOG_IDLE_MS = 5 * 60_000;
/** Jira lỗi khi chưa ghi gì: thử lại theo nhịp này, tính từ lần đầu, trong `AUTO_LOG_RETRY_WINDOW_MS` (206 D-4). */
export const AUTO_LOG_RETRY_MS = 10 * 60_000;
export const AUTO_LOG_RETRY_WINDOW_MS = 60 * 60_000;

/** Kết quả người dùng thấy. `skipped` (đã xét, không báo gì) không ra ngoài. */
export const AUTO_LOG_OUTCOMES = ["logged", "partial", "uncertain", "below_threshold", "no_clean_line", "empty_draft", "missed", "connection", "jira_error"] as const;
export type AutoLogOutcome = (typeof AUTO_LOG_OUTCOMES)[number];
/** Vì sao lô dừng giữa chừng. `interrupted`: app tắt lúc đang ghi. */
export type AutoLogStop = LogBatchStop | "interrupted";

const elapsed = (sinceIso: string, now: Date): number => now.getTime() - Date.parse(sinceIso);

/** Đã quá hạn log bù. Đúng 24 giờ vẫn log. */
export function isAutoLogMissed(dueAt: string, now: Date): boolean {
  return elapsed(dueAt, now) > AUTO_LOG_CATCH_UP_MS;
}

/** App không chạy lúc tới giờ hẹn (206 "Log bù"). Đợi người dùng sửa xong hay thử lại Jira không tính là muộn. */
export function isAutoLogLate(dueAt: string, claimedAt: string): boolean {
  return elapsed(dueAt, new Date(claimedAt)) >= AUTO_LOG_LATE_MS;
}

/** Nháp vừa đổi (206 AC-6). Mốc lưu ở tương lai (đồng hồ máy từng chạy sai) thì bỏ qua, không đợi mãi. */
export function isDraftBusy(savedAt: string | null, now: Date): boolean {
  if (savedAt === null) return false;
  const age = elapsed(savedAt, now);
  return age >= 0 && age < AUTO_LOG_IDLE_MS;
}

/** Lần thử lại kế tiếp sau một lần Jira lỗi, trên lưới 10 phút kể từ lần đầu; hết 1 giờ → `null`. */
export function nextAutoLogRetryOf(firstTriedAt: string, now: Date): Date | null {
  const first = Date.parse(firstTriedAt);
  const step = Math.floor(Math.max(0, now.getTime() - first) / AUTO_LOG_RETRY_MS) + 1;
  return step * AUTO_LOG_RETRY_MS > AUTO_LOG_RETRY_WINDOW_MS ? null : new Date(first + step * AUTO_LOG_RETRY_MS);
}

/**
 * Kết quả của một lần đã tới bước ghi (206 "Kết quả của một lần chạy"). `left` = dòng còn trong nháp, không kể dòng vừa thành chưa rõ.
 * `null` = chưa dòng nào được gửi vì app không lưu được: thử lại được.
 */
export function writtenOutcomeOf(r: { readonly logged: number; readonly uncertain: number; readonly left: number; readonly stopped: AutoLogStop | null }): AutoLogOutcome | null {
  if (r.uncertain > 0) return "uncertain";
  if (r.logged > 0) return r.left > 0 ? "partial" : "logged";
  switch (r.stopped) {
    case null:
      return "no_clean_line"; // Jira từ chối từng dòng: không gì lên, mọi dòng ở lại cần xem
    case "unauthorized":
      return "connection";
    case "storage":
    case "interrupted":
      return null;
    default:
      return "jira_error";
  }
}
