import type { JiraFlavor, JiraUnreachableReason, JiraWorklogDelete, JiraWorklogEntryRead, JiraWorklogRead, JiraWorklogUpdate, JiraWorklogWrite } from "../../../shared/ports/jira-gateway.port.ts";
import type { PatRejection } from "../domain/jira-connection.ts";
import type { JiraServerCheck } from "../domain/jira-server-check.ts";

/** Lý do từ chối Lưu token (089 D-8): mã lỗi của use case hoặc `kind` của `whoAmI` khác `ok`. */
export type PatSaveRefusal =
  | "invalid_token"
  | "invalid_email"
  | "flavor_mismatch"
  | "jira_url_not_set"
  | "identity_mismatch"
  | "identity_linked_elsewhere"
  | "secret_store_unavailable"
  | "unauthorized"
  | "forbidden"
  | "redirect"
  | "http"
  | "not_jira"
  | "unreachable";

/** Trường phụ chỉ mã (089 D-8). (102 D-9) `flavor`: loại Jira của thông tin đăng nhập; chỉ `cloud` in ra (` flavor=cloud`), Server giữ nguyên byte. */
export interface JiraLineDetail {
  readonly status?: number;
  readonly cause?: JiraUnreachableReason;
  readonly flavor?: JiraFlavor;
}

/** Số đếm của dòng `[jira] RULE_TICKET_CHECK` (093b D-7). */
export interface RuleTicketCheckCounts {
  readonly tickets: number;
  readonly read: number;
  readonly ok: number;
  readonly notFound: number;
  readonly forbidden: number;
  readonly skipped: number;
}

/** Số đếm của dòng `[jira] TICKET_TITLES` (201). */
export type TicketTitleCounts = Omit<RuleTicketCheckCounts, "skipped">;

const flavorSuffix = (flavor: JiraFlavor | undefined): string => (flavor === "cloud" ? " flavor=cloud" : "");
const detail = (d: JiraLineDetail): string =>
  `${d.status !== undefined ? ` status=${d.status}` : ""}${d.cause !== undefined ? ` cause=${d.cause}` : ""}${flavorSuffix(d.flavor)}`;

/**
 * Dòng log `[jira]` (088 D-7, 089 D-8). Chỉ mã và userId: KHÔNG bao giờ chứa địa chỉ Jira, host, đường dẫn, phiên bản, thân response,
 * token, dạng che, `key`, `name` hay `displayName` Jira. (102 D-9) Cũng không bao giờ email, API token hay `accountId` Jira Cloud.
 */
export const jiraLine = {
  urlSet: (by: number, scheme: "http" | "https"): string => `[jira] URL_SET by=${by} scheme=${scheme}`,
  /** (102 D-2, D-9) Admin đổi Loại Jira thật sự (chỉ khi loại khác loại đang đọc được). */
  flavorSet: (by: number, flavor: JiraFlavor): string => `[jira] FLAVOR_SET by=${by} flavor=${flavor}`,
  serverCheck: (check: JiraServerCheck): string =>
    `[jira] SERVER_CHECK result=${check.kind}${"status" in check ? ` status=${check.status}` : ""}${"reason" in check ? ` reason=${check.reason}` : ""}${"pat" in check ? ` pat=${check.pat}` : ""}`,
  /** (102 D-6, D-9) `relinked`: liên kết khác loại được thay; `flavor` `cloud` thêm hậu tố ` flavor=cloud`. */
  patSaved: (by: number, link: "created" | "kept" | "relinked", flavor?: JiraFlavor): string => `[jira] PAT_SAVED by=${by} link=${link}${flavorSuffix(flavor)}`,
  patSaveRefused: (by: number, reason: PatSaveRefusal, d: JiraLineDetail = {}): string => `[jira] PAT_SAVE_REFUSED by=${by} reason=${reason}${detail(d)}`,
  patDeleted: (by: number): string => `[jira] PAT_DELETED by=${by}`,
  patCheck: (by: number, result: string, d: JiraLineDetail = {}): string => `[jira] PAT_CHECK by=${by} result=${result}${detail(d)}`,
  patNeedsReentry: (user: number, cause: PatRejection): string => `[jira] PAT_NEEDS_REENTRY user=${user} cause=${cause}`,
  linkRemoved: (user: number, by: number, pat: "deleted" | "none"): string => `[jira] LINK_REMOVED user=${user} by=${by} pat=${pat}`,
  /**
   * Một lần đọc worklog có gọi Jira (090 D-9): chỉ số đếm và mã. `mine` = số worklog của chính người đọc trong khoảng (chỉ khi `ok`).
   * Không bao giờ có ngày được hỏi, khoá ticket, summary, tác giả, JQL, địa chỉ hay token.
   */
  worklogRead: (by: number, days: number, read: JiraWorklogRead, ms: number, mine: number): string => {
    const d: JiraLineDetail = { ...("status" in read ? { status: read.status } : {}), ...("reason" in read ? { cause: read.reason } : {}) };
    const counts = read.kind === "ok" ? ` issues=${read.issues} worklogs=${read.worklogs.length} mine=${mine}` : "";
    return `[jira] WORKLOG_READ by=${by} days=${days} result=${read.kind}${detail(d)} requests=${read.requests} ms=${Math.max(0, Math.round(ms))}${counts}`;
  },
  /**
   * Một lần làm mới bản đếm ngày thiếu ở nền (092 D-9): `result` = `ok`, `empty` (cửa sổ rỗng, không gọi Jira) hoặc `kind` lỗi đọc;
   * `reads` = số lần đọc Jira (0–2); `days` = số ngày của cửa sổ, chỉ khi `ok`. Không bao giờ có số ngày thiếu, ngày, khoá ticket, token, host.
   */
  reminderCount: (by: number, result: "empty" | JiraWorklogRead["kind"], reads: number, ms: number, days?: number): string =>
    `[jira] REMINDER_COUNT by=${by} result=${result} reads=${reads} ms=${Math.max(0, Math.round(ms))}${days !== undefined ? ` days=${days}` : ""}`,
  /**
   * Một lần kiểm ticket lúc xem trước lô log (096 D-11): số ticket đã đọc và kết quả chung (`ok`, hay `kind` lỗi làm dừng việc kiểm).
   * Không bao giờ có khoá ticket, summary, ngày, địa chỉ hay token.
   */
  issueCheck: (by: number, tickets: number, result: string, ms: number): string => `[jira] ISSUE_CHECK by=${by} tickets=${tickets} result=${result} ms=${Math.max(0, Math.round(ms))}`,
  /**
   * Một lần kiểm ticket của bộ rule (093b D-7), chỉ khi có ít nhất một lần đọc: `tickets` = số khoá khác nhau của bộ, `read` = số lần gọi
   * `readIssue`, số đếm theo trạng thái, `result` = `ok` hay `kind` làm dừng việc kiểm. Không bao giờ có khoá ticket, `ruleSetId`, tên dự án,
   * địa chỉ, token hay email.
   */
  ruleTicketCheck: (by: number, c: RuleTicketCheckCounts, result: string, ms: number): string =>
    `[jira] RULE_TICKET_CHECK by=${by} tickets=${c.tickets} read=${c.read} ok=${c.ok} notFound=${c.notFound} forbidden=${c.forbidden} skipped=${c.skipped} result=${result} ms=${Math.max(0, Math.round(ms))}`,
  /**
   * Một lần đọc title ticket cho bảng nháp (201), chỉ khi có ít nhất một lần đọc: `tickets` = số khoá được hỏi, còn lại như dòng trên. Không
   * bao giờ có khoá ticket, title, địa chỉ, token hay email.
   */
  ticketTitles: (by: number, c: TicketTitleCounts, result: string, ms: number): string =>
    `[jira] TICKET_TITLES by=${by} tickets=${c.tickets} read=${c.read} ok=${c.ok} notFound=${c.notFound} forbidden=${c.forbidden} result=${result} ms=${Math.max(0, Math.round(ms))}`,
  /**
   * Một lần ghi worklog lên Jira (096 D-11): chỉ `kind` và mã. Không bao giờ có ngày, khoá ticket, description, câu lỗi Jira, worklog id,
   * địa chỉ hay token.
   */
  worklogWrite: (by: number, write: JiraWorklogWrite, ms: number): string =>
    `[jira] WORKLOG_WRITE by=${by} result=${write.kind}${"status" in write ? ` status=${write.status}` : ""}${"reason" in write ? ` reason=${write.reason}` : ""} ms=${Math.max(0, Math.round(ms))}`,
  /**
   * Một lần chuyển ngày worklog đã tới bước sửa (204): `result` = kết luận, `write` = mã của lần sửa, `readBack` = mã của lần đọc lại (`-` khi
   * không đọc lại), `verify` = số cảnh báo giờ/mô tả. Không bao giờ có ngày, khoá ticket, worklog id, mô tả, câu lỗi Jira, địa chỉ hay token.
   */
  worklogMove: (by: number, result: "moved" | "failed" | "uncertain", write: JiraWorklogUpdate, readBack: JiraWorklogEntryRead["kind"] | null, verify: number, ms: number): string =>
    `[jira] WORKLOG_MOVE by=${by} result=${result} write=${write.kind}${"status" in write ? ` status=${write.status}` : ""}${"reason" in write ? ` reason=${write.reason}` : ""} readBack=${readBack ?? "-"} verify=${verify} ms=${Math.max(0, Math.round(ms))}`,
  /** Chuyển ngày dừng trước bước sửa vì không đọc được worklog (204): chỉ mã của lần đọc. */
  worklogMoveRefused: (by: number, read: Exclude<JiraWorklogEntryRead, { readonly kind: "ok" }>): string =>
    `[jira] WORKLOG_MOVE by=${by} result=refused read=${read.kind}${"status" in read ? ` status=${read.status}` : ""}${"reason" in read ? ` reason=${read.reason}` : ""}`,
  /**
   * Một lần xoá worklog khi hoàn tác lần tự log (207): `result` = mã của lần xoá, `readBack` = có đọc lại không và thấy gì (`-` khi không đọc lại).
   * Không bao giờ có ngày, khoá ticket, worklog id, mô tả, câu lỗi Jira, địa chỉ hay token.
   */
  worklogDelete: (by: number, result: JiraWorklogDelete, readBack: "gone" | "present" | "unknown" | null, ms: number): string =>
    `[jira] WORKLOG_DELETE by=${by} result=${result.kind}${"status" in result ? ` status=${result.status}` : ""}${"reason" in result ? ` reason=${result.reason}` : ""} readBack=${readBack ?? "-"} ms=${Math.max(0, Math.round(ms))}`,
  /** Jira đã chuyển ngày nhưng bản ghi đã log của tool không cập nhật được (204 D-6). */
  worklogMoveNotRecorded: (by: number): string => `[jira] WORKLOG_MOVE_NOT_RECORDED by=${by}`,
};
