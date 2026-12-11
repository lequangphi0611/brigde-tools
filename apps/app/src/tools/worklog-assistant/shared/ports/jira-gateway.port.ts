/**
 * Cổng Jira Server/DC (088, ADR-0044): ACL dùng chung trong tool `worklog-assistant`. File này giữ kiểu giá trị của cổng;
 * mỗi story thêm phương thức thì thêm cùng ca fake + ca contract (`testing/jira-gateway.contract.ts`).
 */

/** Địa chỉ Jira đã qua `parseJiraBaseUrl` (Worklog domain): tuyệt đối http/https, không user:pass/query/fragment/`/rest/`, không `/` cuối. */
export type JiraBaseUrl = string & { readonly __brand: "JiraBaseUrl" };

/** Lý do không có HTTP response từ Jira (088 D-4). */
export const JIRA_UNREACHABLE_REASONS = ["timeout", "dns", "refused", "tls", "network"] as const;
export type JiraUnreachableReason = (typeof JIRA_UNREACHABLE_REASONS)[number];

/**
 * Kết quả `GET <baseUrl>/rest/api/2/serverInfo` không xác thực (088 D-4). Không mang URL, host, thân response hay `message` lỗi.
 * - `ok`: 2xx, JSON có `version` đúng dạng; `deploymentType` chỉ giữ nếu là chuỗi ngắn, còn lại `null`.
 * - `auth_required`: 401/403 (dự kiến khi admin Jira chặn người ẩn danh). `redirect`: 3xx (không đi theo).
 * - `http`: mã 4xx/5xx khác. `not_jira`: 2xx nhưng không đúng dạng Jira. `unreachable`: không có HTTP response.
 */
export type JiraServerProbe =
  | { readonly kind: "ok"; readonly version: string; readonly versionNumbers: readonly number[]; readonly deploymentType: string | null }
  | { readonly kind: "auth_required"; readonly status: 401 | 403 }
  | { readonly kind: "redirect"; readonly status: number }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "not_jira" }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };

export interface JiraCallOptions {
  /** Thời gian chờ tối đa của cả lời gọi (kết nối + đọc thân). */
  readonly timeoutMs: number;
  /** Huỷ từ phía người gọi (vd request HTTP của admin bị đóng) → `unreachable` `timeout`. */
  readonly signal?: AbortSignal;
}

/**
 * Cổng Jira (088 D-4, ADR-0044). Mọi lời gọi chỉ tới `baseUrl` đã kiểm + đường dẫn cố định; không đi theo chuyển hướng,
 * không thử lại. Không ném cho ca dự kiến (mọi lỗi mạng → `unreachable`). Ngoài transaction.
 */
export interface JiraGateway {
  /** `GET <baseUrl>/rest/api/2/serverInfo`, không xác thực (088). Mỗi lần gọi đúng một request. */
  checkServer(baseUrl: JiraBaseUrl, opts: JiraCallOptions): Promise<JiraServerProbe>;
}
