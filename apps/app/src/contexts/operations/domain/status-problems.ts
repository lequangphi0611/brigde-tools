import type { EnvironmentState } from "./environment-report.ts";

export type StatusProblem = "github" | "claude_cli" | "poll_failed" | "poll_overdue" | "engine_failed";

/** Kiểu input khai báo lại (Operations không import domain Tracking/Translation); read model ánh xạ. */
export interface StatusProblemsInput {
  readonly environment: EnvironmentState;
  readonly lastPoll: { readonly status: "BASELINE" | "OK" | "PARTIAL" | "FAIL" } | null;
  readonly pollOverdue: boolean;
  /** Có project đã cấu hình (022). `false` → không báo vấn đề poll (bản ghi cũ của project trước không còn ý nghĩa). */
  readonly pollConfigured: boolean;
  readonly lastEngineRun: { readonly outcome: string } | null;
}

/**
 * Danh sách vấn đề vận hành (huy hiệu sidebar, trường `problems`), thứ tự cố định, không trùng.
 * Chưa kiểm / chưa poll / chưa gọi Claude, chu kỳ PARTIAL, job lỗi và `input_too_large` không phải vấn đề (009 AC-24).
 */
export function statusProblems(input: StatusProblemsInput): StatusProblem[] {
  const problems: StatusProblem[] = [];
  const last = input.environment.last;
  if (last?.github.status === "fail") problems.push("github");
  if (last && last.claudeCli.status !== "ok") problems.push("claude_cli");
  // chưa có project (pollConfigured = false): không có vấn đề poll
  if (input.pollConfigured) {
    if (input.lastPoll?.status === "FAIL") problems.push("poll_failed");
    else if (input.pollOverdue) problems.push("poll_overdue");
  }
  const outcome = input.lastEngineRun?.outcome;
  if (outcome !== undefined && outcome !== "ok" && outcome !== "input_too_large") problems.push("engine_failed");
  return problems;
}
