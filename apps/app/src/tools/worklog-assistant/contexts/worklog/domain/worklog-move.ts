import type { JiraWorklog, JiraWorklogStarted } from "../../../shared/ports/jira-gateway.port.ts";
import { VN_UTC_OFFSET_MINUTES, vnDateOf, vnDaysBetween, type VnDate } from "./vn-date.ts";

/** Chuyển ngày một worklog đã log (204). Thuần: không I/O, không đồng hồ. */

const DAY_MS = 86_400_000;

/**
 * `started` mới (204 D-4): cùng giờ, phút, giây VN, chỉ đổi ngày `from` → `to`. Dạng `YYYY-MM-DDTHH:mm:ss.SSS+0700` như lần ghi (096 D-6).
 * `startedAt` là ISO UTC của `parseJiraDateTime`, có ngày VN là `from`.
 */
export function movedStartedOf(startedAt: string, from: VnDate, to: VnDate): JiraWorklogStarted {
  const moved = Date.parse(startedAt) + vnDaysBetween(from, to) * DAY_MS;
  return new Date(moved + VN_UTC_OFFSET_MINUTES * 60_000).toISOString().replace("Z", "+0700") as JiraWorklogStarted;
}

/** Điều khác thường của worklog sau khi chuyển: Jira đổi số giờ, hay đổi/mất mô tả. */
export type MovedCheck = "check_time" | "check_description";

/** So worklog trước và sau khi chuyển (204 D-5): lần sửa chỉ gửi `started`, nên giờ và mô tả phải y nguyên. */
export function movedChecksOf(before: Pick<JiraWorklog, "timeSpentSeconds" | "comment">, after: Pick<JiraWorklog, "timeSpentSeconds" | "comment">): MovedCheck[] {
  const out: MovedCheck[] = [];
  if (after.timeSpentSeconds !== before.timeSpentSeconds) out.push("check_time");
  if (after.comment !== before.comment) out.push("check_description");
  return out;
}

/** Ngày VN của một worklog. */
export const worklogDateOf = (worklog: Pick<JiraWorklog, "startedAt">): VnDate => vnDateOf(new Date(worklog.startedAt));
