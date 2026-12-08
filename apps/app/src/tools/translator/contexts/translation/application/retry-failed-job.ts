import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { RetryFailedResult, TranslationJobRepository } from "./translation-job-repository.port.ts";

/** Dịch lại job lỗi (006b): mở lại job `failed` (không unlisten, không event). Người gọi nudge worker sau commit. */
export class RetryFailedJob {
  constructor(private readonly deps: { readonly jobs: TranslationJobRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  run(jobId: number): RetryFailedResult {
    const { jobs, unitOfWork, clock } = this.deps;
    return unitOfWork.run(() => jobs.retryFailed(jobId, clock.now().toISOString()));
  }
}
