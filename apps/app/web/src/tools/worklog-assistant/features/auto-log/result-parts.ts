import type { AutoLogSummary } from "../../shared/auto-log-result.ts";
import { formatWorklogDuration } from "../../shared/format-duration.ts";
import { weekdayOf } from "../../shared/vn-time.ts";
import { resultCopy } from "./result-copy.ts";

/** Mảnh câu chung của banner (phần tải đầu) và câu trang ngày (`result-text.ts`, tải sau). Thuần. */

export const minutesText = (minutes: number): string => formatWorklogDuration(minutes * 60);

/** "T3 29/12". */
export const shortDayLabel = (date: string): string => `${resultCopy.shortDays[weekdayOf(date) - 1]} ${date.slice(8)}/${date.slice(5, 7)}`;

/** Vì sao chưa log dòng nào. */
export function notLoggedWhy(r: AutoLogSummary): string {
  const t = resultCopy.why;
  switch (r.outcome) {
    case "below_threshold":
      return t.below(minutesText(r.missingMinutes ?? 0));
    case "empty_draft":
      return t.empty;
    case "missed":
      return r.late ? t.missedOff : t.missedBusy;
    case "connection":
      return t.connection;
    case "jira_error":
      return t.jira;
    default:
      return t.left(r.leftLines);
  }
}
