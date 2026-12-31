import { duplicatesOf, type ExistingWorklog } from "./duplicate-check.ts";
import { busySlotOf, placeStarts, type BusySlot } from "./log-batch.ts";
import { checkDraftLine, LOG_BLOCKS, LOG_WARNINGS, type IssueCheck } from "./log-check.ts";
import type { VnDate } from "./vn-date.ts";
import type { DraftEntry, DraftRuleSet } from "./worklog-draft.ts";

/**
 * Dòng sạch và điều sẽ xảy ra với nháp của một ngày lúc tự log (205 "Dòng sạch", ADR-0077). Một luật cho cả lúc nhìn trước ở bảng nháp và lúc
 * chạy thật (206). Thuần: không I/O, không đồng hồ.
 */

/** Lý do một dòng ở lại nháp, theo thứ tự cố định: mã chặn, cảnh báo của lần log tay, người dùng giữ lại, rồi chưa rõ đã ghi (206). */
export const AUTO_LOG_STAY_REASONS = [...LOG_BLOCKS, ...LOG_WARNINGS, "held", "uncertain"] as const;
export type AutoLogStayReason = (typeof AUTO_LOG_STAY_REASONS)[number];

/** Kết quả đọc một ticket trên Jira. */
export type TicketCheck = "ok" | IssueCheck;

/** Điều đã biết từ Jira. `worklogs: null` = chưa đọc được worklog của ngày; ticket vắng trong `tickets` = chưa đọc được. */
export interface AutoLogJiraFacts {
  /** Worklog của chính người dùng trong ngày của nháp. */
  readonly worklogs: readonly ExistingWorklog[] | null;
  /** Comment tool đã gửi theo worklog id (097). */
  readonly toolComments: ReadonlyMap<string, string>;
  readonly tickets: ReadonlyMap<string, TicketCheck>;
}

export interface AutoLogLine {
  readonly entry: DraftEntry;
  readonly reasons: readonly AutoLogStayReason[];
  /** Đã kiểm đủ với Jira chưa. `false` mà `reasons` rỗng = **chưa biết**, không phải sạch. */
  readonly checked: boolean;
  /** Phút bắt đầu app sẽ ghi (từ 00:00 giờ VN); chỉ có ở dòng sạch. */
  readonly start: number | null;
}

/** Dòng sạch: đã kiểm đủ và không có lý do nào ở lại. Chỉ dòng này được tự log. */
export function isCleanLine(line: AutoLogLine): boolean {
  return line.checked && line.reasons.length === 0;
}

/**
 * Xét từng dòng nháp của **một ngày** (205 "Dòng sạch"). Mỗi dòng mang mọi lý do đã biết. Chồng giờ chỉ xét giữa worklog đã có và các dòng thật sự
 * sẽ log: dòng ở lại vì lý do khác, hoặc chính nó chồng giờ, không chiếm chỗ của dòng sau.
 */
export function autoLogLinesOf(entries: readonly DraftEntry[], ctx: { readonly today: VnDate; readonly ruleSet: DraftRuleSet | null; readonly jira: AutoLogJiraFacts }): AutoLogLine[] {
  const { worklogs, toolComments, tickets } = ctx.jira;
  const issueChecks = new Map([...tickets].filter((t): t is [string, IssueCheck] => t[1] !== "ok"));
  const slots: BusySlot[] = (worklogs ?? []).map(busySlotOf);
  return entries.map((entry): AutoLogLine => {
    const check = checkDraftLine(entry, { today: ctx.today, ruleSet: ctx.ruleSet, issueChecks });
    const found = new Set<AutoLogStayReason>([...check.blocks, ...check.warnings]);
    if (entry.held) found.add("held");
    if (entry.uncertain) found.add("uncertain");
    if (worklogs !== null && duplicatesOf(entry, worklogs, toolComments).length > 0) found.add("possible_duplicate");
    const checked = worklogs !== null && entry.logTicket !== null && tickets.has(entry.logTicket);
    let start: number | null = null;
    if (checked && found.size === 0 && entry.durationMinutes !== null) {
      const placed = placeStarts([{ date: entry.date, durationMinutes: entry.durationMinutes }], slots)[0]!;
      if (placed.overlaps) found.add("time_overlap");
      else {
        start = placed.start;
        slots.push({ date: entry.date, start, end: start + entry.durationMinutes });
      }
    }
    return { entry, reasons: AUTO_LOG_STAY_REASONS.filter((r) => found.has(r)), checked, start };
  });
}

/** Điều sẽ xảy ra khi tới giờ hẹn, với lịch đang có hiệu lực cho ngày đó. */
export type AutoLogOutlook = "empty" | "no_rules" | "all_held" | "no_clean_line" | "unchecked" | "below_threshold" | "ready";

export interface AutoLogDayPlan {
  readonly outlook: AutoLogOutlook;
  readonly cleanLines: number;
  readonly cleanMinutes: number;
  /** Còn thiếu bao nhiêu phút để đạt ngưỡng (làm tròn lên); 0 khi đủ; `null` khi chưa kiểm xong với Jira. */
  readonly missingMinutes: number | null;
}

/**
 * Kết luận cho cả ngày (205 AC-4, AC-7, AC-8). Điều code tự biết chắc (trống, chưa có bộ rule, giữ cả ngày, không dòng nào qua được) nói ngay cả khi
 * chưa đọc Jira, vì Jira chỉ thêm lý do ở lại. Còn dòng nào chưa kiểm được mà chưa thấy lý do, hoặc chưa biết giờ đã log → `unchecked`.
 */
export function autoLogDayPlanOf(lines: readonly AutoLogLine[], ctx: { readonly hasRules: boolean; readonly thresholdMinutes: number; readonly loggedSeconds: number | null }): AutoLogDayPlan {
  const clean = lines.filter(isCleanLine);
  const cleanMinutes = clean.reduce((sum, l) => sum + (l.entry.durationMinutes ?? 0), 0);
  const unknown = lines.some((l) => !l.checked && l.reasons.length === 0);
  const missingMinutes = unknown || ctx.loggedSeconds === null ? null : Math.max(0, Math.ceil(ctx.thresholdMinutes - cleanMinutes - ctx.loggedSeconds / 60));
  const outlook = ((): AutoLogOutlook => {
    if (lines.length === 0) return "empty";
    if (!ctx.hasRules) return "no_rules";
    if (lines.every((l) => l.entry.held)) return "all_held";
    if (clean.length === 0 && !unknown) return "no_clean_line";
    if (missingMinutes === null) return "unchecked";
    return missingMinutes > 0 ? "below_threshold" : "ready";
  })();
  return { outlook, cleanLines: clean.length, cleanMinutes, missingMinutes };
}
