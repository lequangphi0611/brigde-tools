import type { JiraIssueRead, JiraUnreachableReason } from "../../../shared/ports/jira-gateway.port.ts";
import { ruleTicketStatusOf } from "../domain/rule-ticket-check.ts";

/**
 * Phần dùng chung của các use case đọc ticket trên Jira (096 `PreviewLogBatch`, 093b `CheckRuleTickets`, 201 `ReadTicketTitles`): hạn giờ,
 * vòng đọc tuần tự và cách gửi lỗi gọi Jira về trình duyệt. Không gọi cổng ở đây (L17: `readIssue` chỉ ở các use case được liệt kê, truyền
 * vào `readIssuesInOrder` dưới dạng hàm).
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

/** Lý do việc đọc ticket dừng giữa chừng (093b D-8, 201): lỗi gọi Jira không phải 404/403/401. `redirect` không kèm mã. */
export type TicketReadStopDto =
  | { readonly kind: "redirect" | "not_jira" }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };

/** Lỗi gọi Jira làm dừng việc đọc → `stopped` gửi trình duyệt (không bao giờ là 404/403/401: các mã đó không dừng hoặc thành 409). */
export function ticketReadStopOf(read: JiraIssueRead): TicketReadStopDto {
  switch (read.kind) {
    case "http":
      return { kind: "http", status: read.status };
    case "unreachable":
      return { kind: "unreachable", reason: read.reason };
    case "redirect":
      return { kind: "redirect" };
    default:
      return { kind: "not_jira" };
  }
}

/** Kết quả đọc xong của một ticket; `summary` chỉ khác `null` khi `ok` và Jira trả summary đúng dạng. */
export interface SettledTicketRead {
  readonly status: "ok" | "not_found" | "forbidden";
  readonly summary: string | null;
}

/** Kết quả một vòng đọc: ticket không có trong `settled` là chưa đọc được. `reads` = số lần gọi Jira; `failure` = lỗi làm dừng. */
export interface TicketReadRun {
  readonly settled: ReadonlyMap<string, SettledTicketRead>;
  readonly reads: number;
  readonly failure: JiraIssueRead | null;
}

/**
 * Đọc tuần tự các ticket (093b D-4, 201): một request tại một thời điểm, hạn tổng `deadlineMs` (mặc định 30 giây) cùng `signal` của request;
 * 404/403 là kết quả của ticket và đọc tiếp, lỗi khác (kể cả 401) dừng ngay. Cổng ném → `unreachable network` (message có thể chứa token hay
 * địa chỉ: không đi tiếp).
 */
export async function readIssuesInOrder(
  keys: readonly string[],
  read: (key: string, signal: AbortSignal) => Promise<JiraIssueRead>,
  opts: { readonly deadlineMs?: number | undefined; readonly signal?: AbortSignal | undefined },
): Promise<TicketReadRun> {
  const deadline = AbortSignal.timeout(opts.deadlineMs ?? ISSUE_CHECK_TIMEOUT_MS);
  const overall = opts.signal ? AbortSignal.any([deadline, opts.signal]) : deadline;
  const settled = new Map<string, SettledTicketRead>();
  let reads = 0;
  for (const key of keys) {
    if (overall.aborted) return { settled, reads, failure: { kind: "unreachable", reason: "timeout" } };
    reads += 1;
    let result: JiraIssueRead;
    try {
      result = await read(key, overall);
    } catch {
      result = { kind: "unreachable", reason: "network" };
    }
    const status = ruleTicketStatusOf(result);
    if (status === "stop") return { settled, reads, failure: result };
    settled.set(key, { status, summary: result.kind === "ok" ? result.summary : null });
  }
  return { settled, reads, failure: null };
}
