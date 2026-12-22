import { errorHint } from "../../shared/error-hint.ts";
import type { JobView } from "./status-labels.ts";

/**
 * Mã lỗi để hiện hộp "Cách khắc phục lỗi dịch" (121): chỉ admin, khối đầu tiên có job `failed`/`retrying` mà `lastError` có
 * câu hướng dẫn. Job theo issue nên mọi khối chung một lỗi; `running`/`queued` không hiện.
 */
export function translationHintCode(isAdmin: boolean, contents: ReadonlyArray<{ readonly job: JobView | null }>): string | null {
  if (!isAdmin) return null;
  for (const c of contents) {
    const job = c.job;
    if (job && (job.state === "failed" || job.state === "retrying")) return errorHint(job.lastError) !== null ? job.lastError : null;
  }
  return null;
}
