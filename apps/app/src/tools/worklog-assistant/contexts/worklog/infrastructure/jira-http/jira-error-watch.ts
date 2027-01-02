import type { ErrorReporter } from "../../../../../../shared/ports/error-reporter.port.ts";
import { measuredCall, noExternalCalls, waitedCall, type ExternalCalls, type ExternalOutcome } from "../../../../../../shared/ports/external-calls.port.ts";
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

/** Kết quả lần gọi cho số đo tốc độ (222). 429 là Jira bảo gọi chậm lại; người dùng đã bỏ thì không tính. */
function speedOutcomeOf(result: JiraOutcome, signal: AbortSignal | undefined): ExternalOutcome {
  if (result.kind === "http" && result.status === 429) return "limited";
  if (jiraFailureOf(result) === null) return "ok";
  return abandoned(signal) ? "uncounted" : "failed";
}

/**
 * Cổng Jira có báo lỗi (221) và đo thời gian (222): mọi lần Jira không trả lời dùng được đều được báo cho người của request đang xử lý, kể cả khi use
 * case nuốt lỗi và route vẫn trả 200 (kiểm trùng, chat, đếm ngày thiếu). Kết quả trả về không đổi. `checkServer` không báo và không tính vào tỷ lệ hỏng:
 * admin đang thử một địa chỉ.
 */
export function watchJiraErrors(jira: JiraGateway, errors: ErrorReporter, calls: ExternalCalls = noExternalCalls): JiraGateway {
  const watch = async <T extends JiraOutcome>(call: () => Promise<T>, signal: AbortSignal | undefined): Promise<T> => {
    let result: T;
    try {
      result = await measuredCall(calls, "jira", "worklog-assistant", call, { value: (r) => speedOutcomeOf(r, signal), error: () => "failed" });
    } catch (e) {
      errors.report({ kind: "external", tool: "worklog-assistant", code: "jira_failed", detail: "network" }); // như mọi use case hiểu khi cổng ném
      throw e;
    }
    const failure = jiraFailureOf(result);
    if (failure !== null && !abandoned(signal)) errors.report({ kind: "external", tool: "worklog-assistant", code: "jira_failed", detail: failure });
    return result;
  };
  return {
    checkServer: (baseUrl, opts) => waitedCall(calls, "jira", "worklog-assistant", () => jira.checkServer(baseUrl, opts)),
    whoAmI: (baseUrl, auth, opts) => watch(() => jira.whoAmI(baseUrl, auth, opts), opts.signal),
    listWorklogs: (baseUrl, auth, window, opts) => watch(() => jira.listWorklogs(baseUrl, auth, window, opts), opts.signal),
    readIssue: (baseUrl, auth, key, opts) => watch(() => jira.readIssue(baseUrl, auth, key, opts), opts.signal),
    addWorklog: (baseUrl, auth, key, request, opts) => watch(() => jira.addWorklog(baseUrl, auth, key, request, opts), opts.signal),
    readWorklog: (baseUrl, auth, key, worklogId, opts) => watch(() => jira.readWorklog(baseUrl, auth, key, worklogId, opts), opts.signal),
    updateWorklogStarted: (baseUrl, auth, key, worklogId, started, opts) => watch(() => jira.updateWorklogStarted(baseUrl, auth, key, worklogId, started, opts), opts.signal),
    deleteWorklog: (baseUrl, auth, key, worklogId, opts) => watch(() => jira.deleteWorklog(baseUrl, auth, key, worklogId, opts), opts.signal),
  };
}
