import type { SetContentCleanupResult } from "./set-content-cleanup.ts";
import type { CleanupRun } from "./content-cleanup-store.port.ts";

/** Dòng `[cleanup]` của một lượt dọn (230): chỉ số và mã. */
export function formatCleanupLine(run: CleanupRun): string {
  const ms = Date.parse(run.finishedAt) - Date.parse(run.startedAt);
  return `[cleanup] ${run.githubFailed === null ? "OK" : "PARTIAL"} cleaned=${run.cleaned} bytes=${run.bytes} cache=${run.cacheEntries} cacheBytes=${run.cacheBytes} unconfirmed=${run.unconfirmed}${run.githubFailed === null ? "" : ` github=${run.githubFailed}`} ms=${ms}`;
}

/** Dòng `[cleanup]` khi admin bật, chỉnh hay tắt; `null` khi không đổi gì. */
export function formatCleanupRuleLine(result: SetContentCleanupResult, by: number): string | null {
  if (result.kind !== "ok" || !result.changed) return null;
  return result.rule === null ? `[cleanup] RULE off by=${by}` : `[cleanup] RULE on days=${result.rule.afterDays} cache=${result.rule.includesCache ? "on" : "off"} by=${by}`;
}
