import type { JiraWorklog } from "../../../shared/ports/jira-gateway.port.ts";
import { vnDateOf, vnDatesOf, vnDayBounds, type VnDate, type VnDateRange } from "./vn-date.ts";

/** Liên kết Jira của người đọc (089): `key` không đổi khi đổi username; `name` chỉ dùng khi Jira không trả `author.key`. */
export interface MyJiraLink {
  readonly jiraKey: string;
  readonly jiraName: string;
}

/** Worklog là của chính người dùng (090 D-2): so `author.key`; Jira không trả `key` thì so `author.name`; thiếu cả hai → không. Thuần. */
export function isMyWorklog(w: Pick<JiraWorklog, "author">, link: MyJiraLink): boolean {
  if (w.author.key !== null) return w.author.key === link.jiraKey;
  return w.author.name !== null && w.author.name === link.jiraName;
}

/**
 * Worklog của chính người dùng trong khoảng ngày VN (090 D-2): tác giả là người dùng và `started` trong
 * `[vnDayBounds(from).start, vnDayBounds(to).end)`. Worklog của người khác bị bỏ ở đây, trước khi ra khỏi application. Thuần.
 */
export function myWorklogsOf(worklogs: readonly JiraWorklog[], link: MyJiraLink, range: VnDateRange): JiraWorklog[] {
  const start = vnDayBounds(range.from).start.getTime();
  const end = vnDayBounds(range.to).end.getTime();
  return worklogs.filter((w) => {
    const t = Date.parse(w.startedAt); // ISO UTC đã chuẩn hoá bởi parseJiraDateTime
    return isMyWorklog(w, link) && t >= start && t < end;
  });
}

/** Tổng giờ một ngày VN (090 D-2). */
export interface DayTotal {
  readonly date: VnDate;
  /** Tổng `timeSpentSeconds` (số nguyên, không làm tròn). */
  readonly totalSeconds: number;
  /** Sắp xếp `started` tăng dần, rồi `issueKey`, rồi `id`. */
  readonly worklogs: readonly JiraWorklog[];
}

const byNumericString = (a: string, b: string): number => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
function compareWorklogs(a: JiraWorklog, b: JiraWorklog): number {
  return Date.parse(a.startedAt) - Date.parse(b.startedAt) || (a.issueKey < b.issueKey ? -1 : a.issueKey > b.issueKey ? 1 : 0) || byNumericString(a.id, b.id);
}

/**
 * Gom worklog theo ngày VN của `started` (cả thời lượng thuộc ngày bắt đầu): mỗi ngày của khoảng một phần tử, ngày không có worklog
 * → `0` và danh sách rỗng. Worklog ngoài khoảng bị bỏ. Thuần.
 */
export function dayTotalsOf(worklogs: readonly JiraWorklog[], range: VnDateRange): DayTotal[] {
  const byDay = new Map<string, JiraWorklog[]>();
  for (const w of worklogs) {
    const day = vnDateOf(new Date(w.startedAt));
    const list = byDay.get(day);
    if (list) list.push(w);
    else byDay.set(day, [w]);
  }
  return vnDatesOf(range).map((date) => {
    const list = (byDay.get(date) ?? []).sort(compareWorklogs);
    return { date, totalSeconds: list.reduce((sum, w) => sum + w.timeSpentSeconds, 0), worklogs: list };
  });
}
