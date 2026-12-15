import type { JiraUnreachableReason } from "../../../shared/ports/jira-gateway.port.ts";

/**
 * Phần dùng chung của các use case đọc ticket trên Jira (096 `PreviewLogBatch`, 093b `CheckRuleTickets`): hạn giờ và cách gửi lỗi gọi Jira
 * về trình duyệt. Không gọi cổng ở đây (L17: `readIssue` chỉ ở các use case được liệt kê).
 */

/** Hạn tổng của việc đọc ticket (096 D-9, 093b D-4); mỗi lần đọc ≤ 10 giây. */
export const ISSUE_CHECK_TIMEOUT_MS = 30_000;
export const ISSUE_READ_TIMEOUT_MS = 10_000;

/** Lỗi gọi Jira gửi trình duyệt (096 D-12 `check`): `redirect` không kèm mã (như 088–090). */
export type JiraCheckDto =
  | { readonly kind: "redirect" | "not_jira" | "forbidden" }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };

/** Lỗi gọi Jira (không phải 404/403/401) → `check` gửi trình duyệt. */
export function jiraCheckOf(r: { readonly kind: string; readonly status?: number; readonly reason?: JiraUnreachableReason }): JiraCheckDto {
  if (r.kind === "http" && r.status !== undefined) return { kind: "http", status: r.status };
  if (r.kind === "unreachable" && r.reason !== undefined) return { kind: "unreachable", reason: r.reason };
  if (r.kind === "forbidden") return { kind: "forbidden" };
  if (r.kind === "redirect") return { kind: "redirect" };
  return { kind: "not_jira" };
}
