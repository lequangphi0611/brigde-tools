import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { TranslationRequester } from "../domain/translation-job.ts";
import type { RetryFailedResult, TranslationJobRepository } from "./translation-job-repository.port.ts";

/**
 * Dịch lại job lỗi (006b): mở lại job `failed` (không unlisten, không event). Người gọi nudge worker sau commit.
 * (116, D-3) Người yêu cầu thành người bấm (admin, luật `app`).
 */
export class RetryFailedJob {
  constructor(private readonly deps: { readonly jobs: TranslationJobRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  run(jobId: number, requester: TranslationRequester): RetryFailedResult {
    const { jobs, unitOfWork, clock } = this.deps;
    return unitOfWork.run(() => jobs.retryFailed(jobId, clock.now().toISOString(), requester));
  }
}
