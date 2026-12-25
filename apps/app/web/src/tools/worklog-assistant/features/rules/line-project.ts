import type { ProjectMappingDto } from "../../shared/project-mapping-dto.ts";

export interface TicketPatterns {
  readonly project: string;
  readonly patterns: readonly string[];
}

/**
 * Dự án của một ticket và mẫu tham chiếu của nó (191 B1), chọn như `projectsOfLine` của server: ticket theo loại việc / ticket mặc định
 * trước, không có thì tiền tố khoá ticket với dự án kiểu A. Chỉ trả khi đúng một dự án khớp và dự án có mẫu; còn lại `null` (không đoán).
 */
export function patternsForTicket(logTicket: string, rows: readonly ProjectMappingDto[] | null): TicketPatterns | null {
  const ticket = logTicket.trim().toUpperCase();
  if (ticket === "" || rows === null) return null;
  let found = rows.filter((r) => r.defaultLogTicket?.toUpperCase() === ticket || r.workTypeTickets.some((w) => w.ticket.toUpperCase() === ticket));
  if (found.length === 0) {
    const prefix = ticket.slice(0, ticket.lastIndexOf("-"));
    found = rows.filter((r) => r.kind === "A" && r.signals.jiraPrefixes.some((p) => p.toUpperCase() === prefix));
  }
  const [only, ...others] = found;
  if (only === undefined || others.length > 0 || only.referencePatterns.length === 0) return null;
  return { project: only.project, patterns: only.referencePatterns };
}
