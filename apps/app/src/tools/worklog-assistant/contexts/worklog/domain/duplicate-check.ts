import type { LogWarning } from "./log-check.ts";
import { vnDateOf, vnTimeOf, type VnDate } from "./vn-date.ts";

/**
 * Cảnh báo log trùng (097 D-1): một dòng nháp trông như đã có worklog trên Jira. Chỉ cảnh báo, không bao giờ chặn. Thuần: không I/O.
 */

/** Lệch thời lượng tối đa (phút) vẫn tính là trùng; biên 15 phút tính là trùng. */
export const DUPLICATE_DURATION_TOLERANCE_MINUTES = 15;
/** Tối đa số worklog khớp trả về cho một dòng. */
export const MAX_DUPLICATES_PER_LINE = 3;

/** Tiêu chí khớp, theo thứ tự cố định. */
export const DUPLICATE_MATCHES = ["duration", "description"] as const;
export type DuplicateMatch = (typeof DUPLICATE_MATCHES)[number];
/** `tool`: worklog có trong bản ghi đã log của chính người dùng (096); `jira`: còn lại (log tay, công cụ khác, lần ghi `uncertain`). */
export type DuplicateSource = "tool" | "jira";

/** Worklog đã có của **chính** người dùng (đã lọc tác giả bởi `ReadMyWorklogs`). */
export interface ExistingWorklog {
  readonly id: string;
  readonly issueKey: string;
  /** ISO UTC. */
  readonly startedAt: string;
  readonly timeSpentSeconds: number;
}

/** Phần của dòng nháp mà luật trùng cần. */
export interface DuplicateCandidateLine {
  readonly date: VnDate;
  readonly logTicket: string | null;
  readonly durationMinutes: number | null;
  readonly description: string;
}

/** Một worklog đã có khớp với dòng nháp. Không comment, không tác giả, không địa chỉ Jira. */
export interface PossibleDuplicate {
  readonly worklogId: string;
  /** `HH:mm` giờ VN của `startedAt`. */
  readonly startTime: string;
  readonly timeSpentSeconds: number;
  readonly source: DuplicateSource;
  readonly match: readonly DuplicateMatch[];
}

/** Chuẩn hoá description để so (097 D-1): NFC → trim → gộp khoảng trắng liên tiếp thành một dấu cách → chữ thường. */
export function normalizeDescription(text: string): string {
  return text.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

/** Worklog cùng ticket (không phân biệt hoa thường) và cùng ngày VN của `startedAt` với dòng. Dòng không ticket → không. */
export function isSameTicketAndDay(line: Pick<DuplicateCandidateLine, "date" | "logTicket">, worklog: Pick<ExistingWorklog, "issueKey" | "startedAt">): boolean {
  if (line.logTicket === null) return false;
  return worklog.issueKey.toUpperCase() === line.logTicket.toUpperCase() && vnDateOf(new Date(worklog.startedAt)) === line.date;
}

const byNumericString = (a: string, b: string): number => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);

/**
 * Worklog đã có mà dòng nháp có khả năng trùng (097 D-1): cùng ticket + cùng ngày VN, và (thời lượng lệch ≤ 15 phút **hoặc** description
 * bằng nhau sau chuẩn hoá với comment tool đã gửi). `toolComments`: comment đã gửi theo worklog id, chỉ các worklog có trong bản ghi đã log
 * của chính người dùng (id có mặt → `source = tool`). Description rỗng không bao giờ khớp. Tối đa 3 mục, sắp `startedAt` rồi `id`. Không
 * "tiêu thụ" worklog: nhiều dòng có thể khớp cùng một worklog.
 */
export function duplicatesOf(line: DuplicateCandidateLine, worklogs: readonly ExistingWorklog[], toolComments: ReadonlyMap<string, string>): PossibleDuplicate[] {
  if (line.logTicket === null) return [];
  const description = normalizeDescription(line.description);
  const found: Array<PossibleDuplicate & { readonly startedMs: number }> = [];
  for (const w of worklogs) {
    if (!isSameTicketAndDay(line, w)) continue;
    const match: DuplicateMatch[] = [];
    if (line.durationMinutes !== null && Math.abs(w.timeSpentSeconds - line.durationMinutes * 60) <= DUPLICATE_DURATION_TOLERANCE_MINUTES * 60) match.push("duration");
    const comment = toolComments.get(w.id);
    if (comment !== undefined && description !== "" && normalizeDescription(comment) === description) match.push("description");
    if (match.length === 0) continue;
    const started = new Date(w.startedAt);
    found.push({ worklogId: w.id, startTime: vnTimeOf(started), timeSpentSeconds: w.timeSpentSeconds, source: comment !== undefined ? "tool" : "jira", match, startedMs: started.getTime() });
  }
  return found
    .sort((a, b) => a.startedMs - b.startedMs || byNumericString(a.worklogId, b.worklogId))
    .slice(0, MAX_DUPLICATES_PER_LINE)
    .map(({ startedMs: _startedMs, ...d }) => d);
}

/** Cảnh báo của dòng sau khi xét trùng: thêm `possible_duplicate` ở cuối (sau cảnh báo 096) khi có ít nhất một worklog khớp. */
export function withDuplicateWarning(warnings: readonly LogWarning[], duplicates: readonly PossibleDuplicate[]): LogWarning[] {
  return duplicates.length > 0 ? [...warnings, "possible_duplicate"] : [...warnings];
}
