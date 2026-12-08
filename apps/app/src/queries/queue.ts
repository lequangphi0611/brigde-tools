import type { TrackingRepository } from "../tools/translator/contexts/tracking/application/tracking-repository.port.ts";
import { titleContentId } from "../tools/translator/contexts/tracking/domain/content.ts";
import type { QueuePauseStore } from "../tools/translator/contexts/translation/application/queue-pause-store.port.ts";
import type { TranslationJobRepository } from "../tools/translator/contexts/translation/application/translation-job-repository.port.ts";
import { strongerReason, type JobErrorCode, type JobItemReason, type TranslationJob } from "../tools/translator/contexts/translation/domain/translation-job.ts";
import type { UnitOfWork } from "../shared/ports/unit-of-work.port.ts";

export type QueueJobState = "running" | "waiting" | "failed";

/** Một hàng của trang hàng đợi (006b). Không phải kiểu domain. */
export interface QueueJobRow {
  readonly jobId: number;
  readonly issueId: string;
  readonly repo: string | null;
  readonly number: number | null;
  readonly projectTitle: string | null;
  readonly titleSource: string;
  readonly titleTranslation: { readonly text: string; readonly stale: boolean } | null;
  readonly state: QueueJobState;
  /** Số nội dung trong job. */
  readonly itemCount: number;
  /** Lý do mạnh nhất trong các mục (`new_issue` > `new_comment` > `requested` > `edited`). */
  readonly reason: JobItemReason;
  readonly createdAt: string;
  /** Chỉ job đang dịch. */
  readonly startedAt: string | null;
  /** Chỉ job chờ thử lại (đã lỗi tạm thời): giờ thử lại. `null` = chạy ngay khi tới lượt. */
  readonly nextAttemptAt: string | null;
  readonly attempts: number;
  readonly maxAttempts: number;
  readonly lastError: JobErrorCode | null;
  /** Job đang dịch đã bị yêu cầu dừng, chờ process thoát. */
  readonly cancelling: boolean;
}

/** DTO của trang hàng đợi. `GET /api/queue` trả đúng hình này. */
export interface QueueView {
  readonly paused: boolean;
  readonly running: readonly QueueJobRow[];
  /** Theo thứ tự worker sẽ lấy. */
  readonly waiting: readonly QueueJobRow[];
  readonly failed: readonly QueueJobRow[];
}

/**
 * Read model (ADR-0013): job của Translation + issue/title của Tracking + cờ tạm dừng. Chỉ đọc, một `UnitOfWork.run`.
 */
export class QueueQuery {
  constructor(
    private readonly deps: {
      tracking: TrackingRepository;
      jobs: TranslationJobRepository;
      pause: QueuePauseStore;
      unitOfWork: UnitOfWork;
      /** `RetryPolicy.maxAttempts`, để hiện "Đã thử a/max lần". */
      retryMaxAttempts: number;
    },
  ) {}

  get(): QueueView {
    const { tracking, jobs, pause, unitOfWork, retryMaxAttempts } = this.deps;
    return unitOfWork.run(() => {
      const queue = jobs.listQueue();
      const all = [...queue.running, ...queue.waiting, ...queue.failed];
      const issueIds = [...new Set(all.map((j) => j.issueId))];
      const titles = new Map(
        tracking
          .listTitles(issueIds)
          .filter((c) => c.id === titleContentId(c.issueId))
          .map((c) => [c.issueId, c] as const),
      );
      const translations = new Map(jobs.listTranslations([...titles.values()].map((t) => t.id)).map((t) => [t.contentId, t]));
      const projectTitles = new Map<string, string | null>();
      const projectTitle = (id: string): string | null => {
        if (!projectTitles.has(id)) projectTitles.set(id, tracking.getProject(id)?.title ?? null);
        return projectTitles.get(id) ?? null;
      };
      const row = (job: TranslationJob, state: QueueJobState): QueueJobRow => {
        const issue = tracking.getIssue(job.issueId);
        const title = titles.get(job.issueId);
        const translation = title ? translations.get(title.id) : undefined;
        return {
          jobId: job.id,
          issueId: job.issueId,
          repo: issue?.repo ?? null,
          number: issue?.number ?? null,
          projectTitle: projectTitle(job.projectId),
          titleSource: title?.text ?? "",
          titleTranslation: translation && title ? { text: translation.text, stale: translation.sourceHash !== title.hash } : null,
          state,
          itemCount: job.items.length,
          reason: job.items.map((i) => i.reason).reduce<JobItemReason>(strongerReason, "edited"),
          createdAt: job.createdAt,
          startedAt: state === "running" ? job.startedAt : null,
          nextAttemptAt: state === "waiting" ? job.nextAttemptAt : null,
          attempts: job.attempts,
          maxAttempts: retryMaxAttempts,
          lastError: job.lastError,
          cancelling: state === "running" && job.cancelRequestedAt !== null,
        };
      };
      return {
        paused: pause.isPaused(),
        running: queue.running.map((j) => row(j, "running")),
        waiting: queue.waiting.map((j) => row(j, "waiting")),
        failed: queue.failed.map((j) => row(j, "failed")),
      };
    });
  }
}
