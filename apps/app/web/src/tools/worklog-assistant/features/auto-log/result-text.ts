import type { AutoLogSummary } from "../../shared/auto-log-result.ts";
import { vnParts } from "../../shared/vn-time.ts";
import type { AutoLogCheckDto } from "./day-result-api.ts";
import { resultCopy } from "./result-copy.ts";
import { minutesText, notLoggedWhy, shortDayLabel } from "./result-parts.ts";

/** Câu "trang ngày" (206): dùng chung cho trang ngày và dòng tự log ở bảng nháp. Thuần. */

/** "SM-14 lệch ngày trên Jira"; chưa có danh sách ticket thì chỉ đếm dòng. */
function checkText(r: AutoLogSummary, checks: readonly AutoLogCheckDto[] | undefined): string {
  const t = resultCopy.result;
  if (checks === undefined || checks.length === 0) return t.checkCount(r.checkLines);
  const items = checks.map((c) => `${c.issueKey} ${c.checks.map((k) => (k === "day" ? t.checkDay : t.checkAuthor)).join(", ")}`);
  return t.checkTickets([...new Set(items)].join(", "));
}

export function resultText(r: AutoLogSummary, checks?: readonly AutoLogCheckDto[]): string {
  const t = resultCopy.result;
  if (r.undoneLines > 0) return t.undone(r.undoneLines);
  const withCheck = (text: string): string => (r.checkLines > 0 ? `${text}, ${checkText(r, checks)}` : text);
  if (r.uncertainLines > 0) return withCheck(t.uncertain(r.loggedLines, r.uncertainLines));
  if (r.loggedLines === 0) return t.not(notLoggedWhy(r));
  if (r.stopped === "unauthorized" || r.stopped === "unreachable") return withCheck(t.lostConnection(r.loggedLines));
  if (r.checkLines > 0) return t.check(r.loggedLines, checkText(r, checks));
  const { date, time } = vnParts(r.late ? r.ranAt : r.dueAt);
  return t.logged(r.late, `${time} ${shortDayLabel(date)}`, r.loggedLines, minutesText(r.loggedMinutes));
}

/** Dáng của kết quả ở trang ngày: hết dòng nháp thì không còn việc nên không cảnh báo, trừ dòng lệch ngày, lệch người. */
export function resultTone(
  r: Pick<AutoLogSummary, "loggedLines" | "leftLines" | "uncertainLines" | "checkLines"> & { readonly outcome?: AutoLogSummary["outcome"] },
  draftEmpty: boolean,
  /** Chỉ trang ngày biết: ngày đã đọc được và chưa có worklog nào. */
  noWorklogs?: boolean,
): "ok" | "warn" | "neutral" {
  if (r.outcome === "empty_draft" && noWorklogs !== undefined) return noWorklogs ? "warn" : "neutral";
  if (r.loggedLines > 0 && r.leftLines === 0 && r.uncertainLines === 0 && r.checkLines === 0) return "ok";
  return draftEmpty && r.checkLines === 0 ? "neutral" : "warn";
}
