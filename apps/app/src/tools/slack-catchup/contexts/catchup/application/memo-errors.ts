import type { ErrorReport } from "../../../../../shared/ports/error-reporter.port.ts";
import { CATCHUP_AI_KEY_FAILURES, type CatchupKeySource } from "./catchup-ai.port.ts";
import type { MemoResult } from "./memo-repository.port.ts";

/** Slack không trả lời dùng được. Lý do khác khi đọc channel là token hay lựa chọn của người dùng, hoặc channel quá dài. */
const SLACK_FAILURES: ReadonlySet<string> = new Set(["slack_unreachable", "slack_error", "slack_rate_limited", "timeout"]);
/** AI hoặc gateway không trả lời dùng được. */
const AI_FAILURES: ReadonlySet<string> = new Set(["timeout", "key_rejected", "access_denied", "rate_limited", "unreachable", "bad_output", "failed", "summary_failed"]);

/**
 * Lỗi của một memo đã chạy xong (221). Memo xong một phần vẫn có thể có lỗi: mỗi lý do chỉ báo một lần dù nhiều channel cùng gặp. Memo hỏng mà không
 * do Slack hay AI thì là lỗi của app, trừ khi không đọc được channel nào vì token của chính người dùng.
 * `keySource`: key của lần gọi AI bị từ chối. Key riêng bị từ chối hay hết hạn mức là lỗi thao tác của người đó (221), key chung là việc của admin.
 */
export function memoErrorsOf(userId: number, result: Pick<MemoResult, "status" | "reason" | "channels">, keySource?: CatchupKeySource): ErrorReport[] {
  const base = { tool: "slack-catchup", source: "memo", userId } as const;
  const errors: ErrorReport[] = [...new Set(result.channels.map((c) => c.read))]
    .filter((read) => SLACK_FAILURES.has(read))
    .map((detail) => ({ ...base, kind: "external", code: "slack_failed", detail }));
  const { status, reason } = result;
  if (reason !== null && AI_FAILURES.has(reason)) errors.push({ ...base, kind: keySource === "user" && CATCHUP_AI_KEY_FAILURES.has(reason) ? "input" : "external", code: "ai_failed", detail: reason });
  if (status === "failed" && errors.length === 0) errors.push({ ...base, kind: reason === "no_channel_read" ? "input" : "system", code: "memo_failed", detail: reason ?? undefined });
  return errors;
}
