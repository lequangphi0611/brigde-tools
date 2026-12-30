/** DTO kết quả tự log (206, "Hợp đồng API"; web không import server). Dùng chung cho nhắc giờ (banner) và feature `auto-log`. */

const OUTCOMES = ["logged", "partial", "uncertain", "below_threshold", "no_clean_line", "empty_draft", "missed", "connection", "jira_error"] as const;
const STOPS: readonly unknown[] = [null, "unauthorized", "unreachable", "uncertain", "deadline", "storage", "interrupted"];

export type AutoLogOutcome = (typeof OUTCOMES)[number];

/** Hoàn tác (207). `available` = còn trong hạn và còn worklog để thử. */
export interface AutoLogUndo {
  readonly available: boolean;
  readonly undoneLines: number;
  readonly undoneMinutes: number;
  /** Lệnh XOÁ chưa rõ kết quả; khác `uncertainLines` của lúc tự log. */
  readonly uncertainLines: number;
  /** Số dòng còn để thử. */
  readonly openLines: number;
}

/** Phần đủ để viết một câu (cũng là `result` của nhìn trước ở bảng nháp). */
export interface AutoLogSummary {
  readonly outcome: string;
  readonly dueAt: string;
  readonly ranAt: string;
  readonly late: boolean;
  readonly loggedLines: number;
  readonly loggedMinutes: number;
  readonly leftLines: number;
  readonly uncertainLines: number;
  readonly checkLines: number;
  readonly missingMinutes: number | null;
  readonly stopped: string | null;
  /** `null` = lần đó không log dòng nào. */
  readonly undo: AutoLogUndo | null;
}

export interface AutoLogResultDto extends AutoLogSummary {
  readonly id: number;
  readonly date: string;
  readonly outcome: AutoLogOutcome;
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isAt = (x: unknown): x is string => typeof x === "string" && !Number.isNaN(Date.parse(x));
const isCount = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;

function parseUndo(x: unknown): AutoLogUndo | null {
  if (!isObject(x)) return null;
  const { available, undoneLines, undoneMinutes, uncertainLines, openLines } = x;
  return typeof available === "boolean" && isCount(undoneLines) && isCount(undoneMinutes) && isCount(uncertainLines) && isCount(openLines) ? { available, undoneLines, undoneMinutes, uncertainLines, openLines } : null;
}

export function parseAutoLogSummary(x: unknown): AutoLogSummary | null {
  if (!isObject(x)) return null;
  const { outcome, dueAt, ranAt, late, loggedLines, loggedMinutes, leftLines, uncertainLines, checkLines, missingMinutes, stopped, undo } = x;
  if (typeof outcome !== "string" || !isAt(dueAt) || !isAt(ranAt) || typeof late !== "boolean" || !(missingMinutes === null || isCount(missingMinutes))) return null;
  if (!isCount(loggedLines) || !isCount(loggedMinutes) || !isCount(leftLines) || !isCount(uncertainLines) || !isCount(checkLines)) return null;
  return { outcome, dueAt, ranAt, late, loggedLines, loggedMinutes, leftLines, uncertainLines, checkLines, missingMinutes, stopped: typeof stopped === "string" ? stopped : null, undo: parseUndo(undo) };
}

export function parseAutoLogResult(x: unknown): AutoLogResultDto | null {
  const summary = parseAutoLogSummary(x);
  if (summary === null || !isObject(x)) return null;
  const { id, date, stopped } = x;
  if (!isCount(id) || typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (!(OUTCOMES as readonly string[]).includes(summary.outcome) || !STOPS.includes(stopped)) return null;
  return { ...summary, id, date, outcome: summary.outcome as AutoLogOutcome };
}
