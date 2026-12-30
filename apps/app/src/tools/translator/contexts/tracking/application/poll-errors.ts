import type { ErrorReport } from "../../../../../shared/ports/error-reporter.port.ts";
import type { PollReport } from "./poll-report.ts";

const base = { tool: "translator", source: "poll", userId: null } as const;

/** Cả vòng quét ném lỗi lạ: chưa biết của board nào. */
export const POLL_ROUND_FAILED: ErrorReport = { ...base, kind: "system", code: "poll_failed", detail: "internal" };

/** Lỗi của một lần quét board (221); `null` = không lỗi. `PARTIAL` là app không ghi được một phần kết quả, không phải GitHub hỏng. */
export function pollErrorOf(report: PollReport): ErrorReport | null {
  if (report.status === "PARTIAL") return { ...base, kind: "system", code: "poll_partial" };
  if (report.status !== "FAIL") return null;
  const { cause } = report;
  if (cause.type === "github") return { ...base, kind: "external", code: "github_failed", detail: cause.reason };
  return { ...base, kind: "system", code: "poll_failed", detail: cause.type };
}
