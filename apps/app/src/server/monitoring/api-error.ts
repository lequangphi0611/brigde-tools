import type { ErrorReport } from "../../shared/ports/error-reporter.port.ts";

/** Loại và mã của một response lỗi, đọc từ mã HTTP và thân JSON. */
export type ApiErrorInfo = Pick<ErrorReport, "kind" | "code" | "detail">;

/** Mã `error` của route nói rằng lời gọi hệ ngoài hỏng → mã chung của hệ ngoài đó. */
const EXTERNAL_CODES: Readonly<Record<string, string>> = {
  github_failed: "github_failed",
  ai_failed: "ai_failed",
  jira_read_failed: "jira_failed",
  jira_check_failed: "jira_failed",
  identity_check_failed: "jira_failed",
  slack_check_failed: "slack_failed",
};
/** Hệ ngoài trả lời được, nhưng từ chối vì token hay quyền của chính người gọi. Không áp cho GitHub: app dùng một tài khoản chung, bị từ chối là hỏng với mọi người. */
const OWN_FAULT: ReadonlySet<string> = new Set([
  "unauthorized", "forbidden", "token_rejected", "scope_unreadable", "scope_extra", "scope_missing", "org_wide_token", "enterprise_missing", "enterprise_mismatch", "workspace_mismatch",
]);
/** Giới hạn do app đặt, không phải Jira hỏng. */
const APP_LIMITS: ReadonlySet<string> = new Set(["too_large", "too_many_issues", "too_many_worklogs"]);

const recordOf = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
const textOf = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/** Lý do cụ thể: `reason`, hoặc lý do/loại/mã HTTP trong `check` (Jira, Slack) và `read` (Jira). Không đọc trường nào khác của thân. */
function detailOf(body: Record<string, unknown> | undefined): string | undefined {
  const nested = recordOf(body?.["check"]) ?? recordOf(body?.["read"]);
  if (nested?.["kind"] === "http" && Number.isInteger(nested["status"])) return `http_${String(nested["status"])}`;
  return textOf(nested?.["reason"]) ?? textOf(nested?.["kind"]) ?? textOf(body?.["reason"]);
}

/**
 * Response lỗi của một route là lỗi gì (221). `null` = không phải lỗi cần ghi: chưa đăng nhập, không có quyền (401, 403), và `GET` trả 4xx, vốn
 * thường là trạng thái bình thường như "chưa kết nối Jira". Chỉ lấy mã; `errorCodeOf` của context bỏ mọi thứ không đúng dạng mã.
 */
export function apiErrorOf(method: string, status: number, rawBody: unknown): ApiErrorInfo | null {
  if (status < 400 || status === 401 || status === 403) return null;
  const body = recordOf(rawBody);
  const code = textOf(body?.["error"]) ?? `http_${status}`;
  const detail = detailOf(body);
  const service = Object.hasOwn(EXTERNAL_CODES, code) ? EXTERNAL_CODES[code] : undefined;
  if (service !== undefined && detail !== undefined && APP_LIMITS.has(detail)) return { kind: "system", code, detail };
  const ownFault = service !== "github_failed" && detail !== undefined && OWN_FAULT.has(detail);
  if (service !== undefined && !ownFault) return { kind: "external", code: service, detail };
  if (status >= 500) return { kind: "system", code, detail };
  return method === "GET" ? null : { kind: "input", code, detail };
}
