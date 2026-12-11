import type { JiraUnreachableReason } from "../../../shared/ports/jira-gateway.port.ts";
import type { PatRejection } from "../domain/jira-connection.ts";
import type { JiraServerCheck } from "../domain/jira-server-check.ts";

/** Lý do từ chối Lưu token (089 D-8): mã lỗi của use case hoặc `kind` của `whoAmI` khác `ok`. */
export type PatSaveRefusal =
  | "invalid_token"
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

/** Trường phụ chỉ mã (089 D-8). */
export interface JiraLineDetail {
  readonly status?: number;
  readonly cause?: JiraUnreachableReason;
}

const detail = (d: JiraLineDetail): string => `${d.status !== undefined ? ` status=${d.status}` : ""}${d.cause !== undefined ? ` cause=${d.cause}` : ""}`;

/**
 * Dòng log `[jira]` (088 D-7, 089 D-8). Chỉ mã và userId: KHÔNG bao giờ chứa địa chỉ Jira, host, đường dẫn, phiên bản, thân response,
 * token, dạng che, `key`, `name` hay `displayName` Jira.
 */
export const jiraLine = {
  urlSet: (by: number, scheme: "http" | "https"): string => `[jira] URL_SET by=${by} scheme=${scheme}`,
  serverCheck: (check: JiraServerCheck): string =>
    `[jira] SERVER_CHECK result=${check.kind}${"status" in check ? ` status=${check.status}` : ""}${"reason" in check ? ` reason=${check.reason}` : ""}${"pat" in check ? ` pat=${check.pat}` : ""}`,
  patSaved: (by: number, link: "created" | "kept"): string => `[jira] PAT_SAVED by=${by} link=${link}`,
  patSaveRefused: (by: number, reason: PatSaveRefusal, d: JiraLineDetail = {}): string => `[jira] PAT_SAVE_REFUSED by=${by} reason=${reason}${detail(d)}`,
  patDeleted: (by: number): string => `[jira] PAT_DELETED by=${by}`,
  patCheck: (by: number, result: string, d: JiraLineDetail = {}): string => `[jira] PAT_CHECK by=${by} result=${result}${detail(d)}`,
  patNeedsReentry: (user: number, cause: PatRejection): string => `[jira] PAT_NEEDS_REENTRY user=${user} cause=${cause}`,
  linkRemoved: (user: number, by: number, pat: "deleted" | "none"): string => `[jira] LINK_REMOVED user=${user} by=${by} pat=${pat}`,
};
