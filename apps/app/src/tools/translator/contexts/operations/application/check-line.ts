import type { EnvironmentReport } from "../domain/environment-report.ts";

/**
 * Dòng log `[check] gh=… claude=…`. Chỉ mã: không login, `GH_HOST`, đường dẫn, phiên bản (gõ lại được để gửi đi).
 */
export function formatCheckLine(report: EnvironmentReport): string {
  const gh = report.github.status === "ok" ? "OK" : `FAIL:${report.github.reason}`;
  const c = report.claudeCli;
  const claude =
    c.status === "ok" ? "OK" : c.status === "config_problem" ? `FAIL:${c.code}${c.field ? `:${c.field}` : ""}` : `FAIL:${c.reason}`;
  return `[check] gh=${gh} claude=${claude}`;
}
