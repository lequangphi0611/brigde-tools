import { referenceMatches } from "./reference-match.ts";
import type { VnDate } from "./vn-date.ts";
import type { DraftEntry, DraftRuleRow, DraftRuleSet } from "./worklog-draft.ts";

/**
 * Kiểm một dòng nháp trước khi log lên Jira (096 D-3, D-4). Thuần: không I/O, không đồng hồ (hôm nay do bên gọi truyền).
 */

/** Tối đa số dòng loggable của một lô (096 D-4, Câu hỏi 5). */
export const MAX_BATCH_LINES = 30;
/** Tối đa số ticket khác nhau mỗi lần xem trước (096 D-4): vượt → `too_many_tickets`, không đọc Jira. */
export const MAX_PREVIEW_TICKETS = 30;

/** Mã chặn theo thứ tự cố định (096 D-4): dòng có ít nhất một mã không được log, ở lại nháp. */
export const LOG_BLOCKS = ["future_date", "ticket_missing", "duration_missing", "description_missing", "reference_missing", "ticket_not_found", "ticket_forbidden"] as const;
export type LogBlock = (typeof LOG_BLOCKS)[number];
/** Cảnh báo (không chặn), theo thứ tự cố định. `possible_duplicate` (097) chỉ thêm lúc xem trước, bởi `withDuplicateWarning`, không bởi `checkDraftLine`. */
export const LOG_WARNINGS = ["outside_rules", "ticket_from_ai_outside", "possible_duplicate"] as const;
export type LogWarning = (typeof LOG_WARNINGS)[number];

/** Một dự án ứng viên của dòng (096 D-3): `via` cho biết ticket khớp theo cách nào. */
export interface LineProject {
  readonly row: DraftRuleRow;
  readonly via: "work_type_ticket" | "default_ticket" | "jira_prefix";
}

const prefixOf = (ticket: string): string => ticket.slice(0, ticket.lastIndexOf("-"));

/**
 * Dự án ứng viên của một dòng (096 D-3), theo thứ tự bộ rule: (1) ticket bằng một ticket theo loại việc hay ticket mặc định của dự án;
 * (2) không dự án nào ở bước 1 → tiền tố khoá ticket nằm trong `signals.jiraPrefixes` của dự án **kiểu A**. Không ticket / không bộ rule /
 * không khớp → rỗng. So không phân biệt hoa thường. Thuần.
 */
export function projectsOfLine(logTicket: string | null, ruleSet: DraftRuleSet | null): LineProject[] {
  if (logTicket === null || ruleSet === null) return [];
  const ticket = logTicket.toUpperCase();
  const byTicket: LineProject[] = [];
  for (const row of ruleSet.rows) {
    if (row.workTypeTickets.some((w) => w.ticket.toUpperCase() === ticket)) byTicket.push({ row, via: "work_type_ticket" });
    else if (row.defaultLogTicket !== null && row.defaultLogTicket.toUpperCase() === ticket) byTicket.push({ row, via: "default_ticket" });
  }
  if (byTicket.length > 0) return byTicket;
  const prefix = prefixOf(ticket);
  return ruleSet.rows.filter((row) => row.kind === "A" && row.signals.jiraPrefixes.some((p) => p.toUpperCase() === prefix)).map((row) => ({ row, via: "jira_prefix" as const }));
}

/**
 * Dòng có tham chiếu cho một dự án ứng viên (096 D-4, Câu hỏi 1): dòng log vào ticket theo loại việc của dự án được miễn; dự án kiểu A thì
 * chính ticket log khớp một mẫu cũng tính; còn lại description phải chứa đoạn khớp một mẫu của dự án ("khớp một là đủ"). Dự án không có mẫu
 * nào → không có gì để kiểm (qua). `workRef` không xét (Câu hỏi 2).
 */
function hasReference(project: LineProject, logTicket: string, description: string): boolean {
  if (project.via === "work_type_ticket") return true;
  const patterns = project.row.referencePatterns;
  if (patterns.length === 0) return true;
  if (project.row.kind === "A" && patterns.some((p) => referenceMatches(p, logTicket))) return true;
  return patterns.some((p) => referenceMatches(p, description));
}

/** Kết quả đọc ticket lúc xem trước (chỉ hai ca chặn; ticket đọc được hay chưa đọc → không có mục). */
export type IssueCheck = "not_found" | "forbidden";

/** Kết quả kiểm một dòng: mã chặn và cảnh báo theo thứ tự cố định. */
export interface DraftLineCheck {
  readonly blocks: readonly LogBlock[];
  readonly warnings: readonly LogWarning[];
}

/**
 * Kiểm một dòng nháp (096 D-4). `issueChecks`: kết quả `readIssue` theo khoá ticket (chỉ khi xem trước; khi log thì rỗng, không đọc Jira).
 * Mã chặn theo thứ tự `LOG_BLOCKS`; `reference_missing` chỉ xét khi dòng có ticket và description (thiếu một trong hai đã bị chặn bằng mã
 * riêng). Cảnh báo `outside_rules` khi dòng có ticket mà không dự án nào (gồm cả khi chưa có bộ rule); `ticket_from_ai_outside` khi
 * `ticketSource = outside`. Thuần.
 */
export function checkDraftLine(
  entry: Pick<DraftEntry, "date" | "logTicket" | "durationMinutes" | "description" | "ticketSource">,
  ctx: { readonly today: VnDate; readonly ruleSet: DraftRuleSet | null; readonly issueChecks?: ReadonlyMap<string, IssueCheck> },
): DraftLineCheck {
  const blocks: LogBlock[] = [];
  const warnings: LogWarning[] = [];
  const description = entry.description.trim();
  if (entry.date > ctx.today) blocks.push("future_date");
  if (entry.logTicket === null) blocks.push("ticket_missing");
  if (entry.durationMinutes === null) blocks.push("duration_missing");
  if (description === "") blocks.push("description_missing");
  const projects = projectsOfLine(entry.logTicket, ctx.ruleSet);
  if (entry.logTicket !== null && description !== "" && projects.length > 0 && !projects.some((p) => hasReference(p, entry.logTicket ?? "", description))) {
    blocks.push("reference_missing");
  }
  const issue = entry.logTicket === null ? undefined : ctx.issueChecks?.get(entry.logTicket);
  if (issue === "not_found") blocks.push("ticket_not_found");
  if (issue === "forbidden") blocks.push("ticket_forbidden");
  if (entry.logTicket !== null && projects.length === 0) warnings.push("outside_rules");
  if (entry.ticketSource === "outside") warnings.push("ticket_from_ai_outside");
  return { blocks, warnings };
}
