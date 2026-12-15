import type { JiraIssueRead } from "../../../shared/ports/jira-gateway.port.ts";
import { isJiraIssueKey } from "./jira-issue-key.ts";
import { ruleTicketsOf, type DraftRuleSet } from "./worklog-draft.ts";

/**
 * Kiểm ticket bộ rule (093b D-2, D-3). Thuần: không I/O. Ticket của bộ chỉ là ticket log mặc định và ticket theo loại việc (`ruleTicketsOf`);
 * mẫu tham chiếu, tiền tố Jira, repo, từ khoá không bao giờ là ticket được kiểm.
 */

/** Trần số ticket khác nhau được đọc mỗi lần kiểm (093b D-2, Câu hỏi 3); phần vượt là `skipped`. */
export const RULE_TICKET_CHECK_MAX = 50;

/** Trạng thái một ticket gửi trình duyệt (093b D-3). `not_found` = 404: không tồn tại **hoặc** không có quyền xem (Jira không phân biệt). */
export type RuleTicketStatus = "ok" | "not_found" | "forbidden" | "unchecked" | "skipped";

/** Kế hoạch kiểm (093b D-2). `keys`: mọi khoá khác nhau theo thứ tự bảng; `toRead` ⊆ `keys` (≤ 50 khoá đúng dạng đầu tiên). */
export interface RuleTicketCheckPlan {
  readonly keys: readonly string[];
  readonly toRead: readonly string[];
  /** Khoá đúng dạng vượt trần: không đọc, trạng thái `skipped`. */
  readonly skipped: readonly string[];
  /** Khoá sai dạng (phòng vệ: Logging Rules kiểm cùng luật nên không xảy ra): không đọc, trạng thái `unchecked`. */
  readonly invalid: readonly string[];
}

/**
 * Ticket cần đọc của một phiên bản bộ rule (093b D-2): thứ tự dòng 0..n, trong mỗi dòng ticket mặc định rồi ticket theo loại việc; trùng
 * giữa dòng/trường chỉ giữ lần gặp đầu (`ruleTicketsOf`, chữ hoa). Khoá sai dạng không bao giờ vào `toRead`.
 */
export function ruleTicketCheckPlan(ruleSet: DraftRuleSet): RuleTicketCheckPlan {
  const keys = [...ruleTicketsOf(ruleSet)];
  const valid = keys.filter((k) => isJiraIssueKey(k));
  return {
    keys,
    toRead: valid.slice(0, RULE_TICKET_CHECK_MAX),
    skipped: valid.slice(RULE_TICKET_CHECK_MAX),
    invalid: keys.filter((k) => !isJiraIssueKey(k)),
  };
}

/** Kết quả một lần `readIssue` → trạng thái của ticket, hoặc `stop` (mọi lỗi khác, kể cả `unauthorized`: dừng việc kiểm). */
export function ruleTicketStatusOf(read: JiraIssueRead): "ok" | "not_found" | "forbidden" | "stop" {
  switch (read.kind) {
    case "ok":
    case "not_found":
    case "forbidden":
      return read.kind;
    default:
      return "stop";
  }
}
