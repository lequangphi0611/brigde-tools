import type { JiraServerCheck } from "../domain/jira-server-check.ts";

/**
 * Dòng log `[jira]` (088 D-7). Chỉ mã: KHÔNG bao giờ chứa địa chỉ Jira, host, đường dẫn, phiên bản, thân response hay token.
 */
export const jiraLine = {
  urlSet: (by: number, scheme: "http" | "https"): string => `[jira] URL_SET by=${by} scheme=${scheme}`,
  serverCheck: (check: JiraServerCheck): string =>
    `[jira] SERVER_CHECK result=${check.kind}${"status" in check ? ` status=${check.status}` : ""}${"reason" in check ? ` reason=${check.reason}` : ""}${"pat" in check ? ` pat=${check.pat}` : ""}`,
};
