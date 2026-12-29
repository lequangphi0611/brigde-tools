import type { ErrorReporter } from "../../../../../../shared/ports/error-reporter.port.ts";
import type { JiraGateway } from "../../../../shared/ports/jira-gateway.port.ts";

type JiraOutcome = { readonly kind: string; readonly status?: number; readonly reason?: string };

/** Jira không trả lời dùng được (mạng, mã HTTP lạ, không phải Jira) → lý do. Từ chối vì token, quyền, ticket hay giới hạn của app → `null`. */
function jiraFailureOf(r: JiraOutcome): string | null {
  switch (r.kind) {
    case "unreachable":
      return r.reason ?? "network";
    case "http":
      return `http_${r.status ?? 0}`;
    case "redirect":
    case "not_jira":
    case "incomplete":
      return r.kind;
    default:
      return null;
  }
}

/** Người dùng đã bỏ request: adapter cũng trả `unreachable` `timeout`, nhưng Jira không hỏng. Hết giờ (`AbortSignal.timeout`) thì vẫn là hỏng. */
const abandoned = (signal: AbortSignal | undefined): boolean => signal?.aborted === true && (signal.reason as { name?: unknown } | undefined)?.name !== "TimeoutError";

/**
 * Cổng Jira có báo lỗi (221): mọi lần Jira không trả lời dùng được đều được báo cho người của request đang xử lý, kể cả khi use case nuốt lỗi và
 * route vẫn trả 200 (kiểm trùng, chat, đếm ngày thiếu). Kết quả trả về không đổi. `checkServer` không báo: admin đang thử một địa chỉ.
 */
export function watchJiraErrors(jira: JiraGateway, errors: ErrorReporter): JiraGateway {
  const watch = async <T extends JiraOutcome>(call: Promise<T>, signal: AbortSignal | undefined): Promise<T> => {
    let result: T;
    try {
      result = await call;
    } catch (e) {
      errors.report({ kind: "external", tool: "worklog-assistant", code: "jira_failed", detail: "network" }); // như mọi use case hiểu khi cổng ném
      throw e;
    }
    const failure = jiraFailureOf(result);
    if (failure !== null && !abandoned(signal)) errors.report({ kind: "external", tool: "worklog-assistant", code: "jira_failed", detail: failure });
    return result;
  };
  return {
    checkServer: (baseUrl, opts) => jira.checkServer(baseUrl, opts),
    whoAmI: (baseUrl, auth, opts) => watch(jira.whoAmI(baseUrl, auth, opts), opts.signal),
    listWorklogs: (baseUrl, auth, window, opts) => watch(jira.listWorklogs(baseUrl, auth, window, opts), opts.signal),
    readIssue: (baseUrl, auth, key, opts) => watch(jira.readIssue(baseUrl, auth, key, opts), opts.signal),
    addWorklog: (baseUrl, auth, key, request, opts) => watch(jira.addWorklog(baseUrl, auth, key, request, opts), opts.signal),
  };
}
