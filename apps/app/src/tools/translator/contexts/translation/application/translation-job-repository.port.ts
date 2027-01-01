import type { ContentChangeReason } from "../../../shared/events/tracking-events.ts";
import type { ContentTranslation, JobErrorCode, JobKeySource, TranslationJob, TranslationRequester } from "../domain/translation-job.ts";

/** Thay đổi nội dung cần dịch (lấy từ `ContentChanged`). */
export interface ContentChange {
  readonly projectId: string;
  readonly issueId: string;
  readonly contentIds: readonly string[];
  readonly reason: ContentChangeReason;
  readonly occurredAt: string;
}

/** Yêu cầu Dịch ngay (011): các nội dung người dùng chọn của một issue. (116) Kèm người bấm + luật key (ghi lên job). */
export interface TranslationRequest {
  readonly projectId: string;
  readonly issueId: string;
  readonly contentIds: readonly string[];
  readonly occurredAt: string;
  readonly requester: TranslationRequester;
}

export interface JobCounts {
  readonly queued: number;
  readonly running: number;
  readonly failed: number;
}

/** Kết quả `cancelForIssue`: số job chờ/lỗi đã xoá, số job đang chạy mới bị yêu cầu huỷ (kèm id để abort). */
export interface CancelledJobs {
  readonly queued: number;
  readonly running: number;
  readonly runningJobIds: readonly number[];
}

export type RetryFailedResult = "ok" | "not_found" | "not_failed";

/** Hàng đợi chia ba nhóm (006b, trang `/queue`). `waiting` theo thứ tự worker sẽ lấy: priority giảm dần, `createdAt`, `id`. */
export interface QueueJobs {
  readonly running: TranslationJob[];
  readonly waiting: TranslationJob[];
  readonly failed: TranslationJob[];
  /** (018) Số job chờ đang bị giữ; không nằm trong `waiting`. */
  readonly held: number;
}

/**
 * Port lưu hàng đợi dịch (ADR-0012). Đồng bộ như `TrackingRepository`; mọi thao tác ghi gọi trong `UnitOfWork.run`.
 * Thời gian (`now`) do caller đưa vào từ `Clock` dạng ISO UTC. Invariant: mỗi issue tối đa một job `queued`/`failed`
 * và một job `running`; job `queued` đang bị giữ (`held`, 018) không được lấy và không nằm trong số đếm hay danh sách job chờ nào; trả job về `queued`/`failed` khi đã có job `queued` cùng issue thì gộp vào job đó.
 */
export interface TranslationJobRepository {
  /** Tạo job mới, gộp vào job `queued`, hoặc mở lại job `failed` của issue. Không sửa job `running`. */
  enqueue(change: ContentChange): TranslationJob;
  /**
   * Dịch ngay (011): ghi các mục `requested` vào job `queued` của issue (gộp), mở lại job `failed` (`attempts = 0`, mục cũ giữ,
   * mục chọn ghi đè `requested`), hoặc tạo job mới. Không sửa job `running`. Priority tính lại (2). (116) Người yêu cầu = người bấm.
   */
  requestTranslation(request: TranslationRequest): TranslationJob;
  /**
   * Lấy job chạy được tại `now` (queued, tới `nextAttemptAt`, issue không có job running; priority giảm dần,
   * rồi `createdAt`, rồi `id`), đặt `running`, `attempts + 1`, `startedAt = now`.
   */
  claimNext(now: string): TranslationJob | undefined;
  /** Ghi đè `content_translation` cho mọi mục rồi xoá job. */
  complete(jobId: number, translations: readonly ContentTranslation[]): void;
  /** Job running → queued với `attempts`/`nextAttemptAt`/`lastError`; gộp vào job queued cùng issue nếu có. */
  reschedule(jobId: number, to: { attempts: number; nextAttemptAt: string; lastError: JobErrorCode }, now: string): void;
  /**
   * Job running → failed; nếu issue đã có job queued thì gộp mục vào job đó và xoá job này. Ngoại lệ: job `input_too_large`
   * không gộp (mục quá dài không được chặn thay đổi mới), job queued giữ nguyên và job lỗi bị bỏ.
   * (116) `attempts` có giá trị khi lần chạy không được tính (lỗi key): ghi đè `attempts` mà claim đã cộng; vắng = giữ.
   */
  fail(jobId: number, lastError: JobErrorCode, now: string, attempts?: number): void;
  /** Bỏ mục không còn tìm thấy; không còn mục thì xoá job. Trả số mục còn lại. */
  keepItems(jobId: number, contentIds: readonly string[]): number;
  /** Xoá job (issue đóng, không còn mục). */
  drop(jobId: number): void;
  /**
   * Mọi job running → queued, `nextAttemptAt = NULL`, giữ `attempts`; gộp nếu đã có job queued. Job đã dùng hết lượt
   * (`attempts >= maxAttempts`, vd làm process chết nhiều lần) → failed `internal` (gộp như `fail`). Job đang huỷ
   * (`cancelRequestedAt`) bị xoá (006b), không tính vào số trả về. Trả số job được trả về queued/failed.
   */
  recover(now: string, maxAttempts: number): number;
  /**
   * Huỷ mọi job của issue (006b, ADR-0020): xoá job `queued`/`failed`, đặt `cancelRequestedAt = now` cho job `running`
   * chưa bị huỷ. Idempotent: gọi lại khi không còn gì thì trả 0/0.
   */
  cancelForIssue(issueId: string, now: string): CancelledJobs;
  /**
   * 120a (ADR-0056 QĐ 2): xoá mọi `content_translation` của các issue đã cho (issue bị xoá khi gỡ board); chia lô 500 id.
   * Không đụng job. Trả số hàng đã xoá. (230) `keepContentIds`: bản dịch của các content này thì giữ.
   */
  deleteTranslationsForIssues(issueIds: readonly string[], keepContentIds?: readonly string[]): number;
  /** Chỉ đọc theo lô (230): issue có job chờ (kể cả đang giữ), đang chạy, hoặc hỏng mà `updatedAt > since`. */
  busyIssues(issueIds: readonly string[], since: string): Set<string>;
  /** Chỉ đọc theo lô (230): cỡ chữ (byte) bản dịch theo issue, trừ các content đã cho. Issue không có thì vắng. */
  translationBytesOf(issueIds: readonly string[], exceptContentIds: readonly string[]): Map<string, number>;
  /**
   * Dịch lại job lỗi (006b): `failed` → `queued`, `attempts = 0`, chạy ngay, `lastError = null`; mục và `createdAt` giữ nguyên.
   * (116) Người yêu cầu = người bấm (admin, luật `app`).
   */
  retryFailed(jobId: number, now: string, requester: TranslationRequester): RetryFailedResult;
  /** (018) Giữ job (chờ, lỗi, đang dịch) của các issue đã cho, trừ job có mục người dùng bấm Dịch ngay. Không đổi `status`. Idempotent. */
  hold(issueIds: readonly string[]): void;
  /** (018) Thả job đang giữ của các issue đã cho (`releaseJob`); không có thì không làm gì. */
  release(issueIds: readonly string[], now: string): void;
  /** (116) Ghi nguồn key của lần chạy đang dở (worker gọi ngay sau khi chọn engine). Chỉ job `running`, không thì ném. */
  recordKeySource(jobId: number, keySource: JobKeySource): void;
  /** Chỉ đọc (006b): mọi job chia theo trạng thái, cho trang hàng đợi. */
  listQueue(): QueueJobs;
  /** `next_attempt_at` nhỏ nhất của các job `queued` có `next_attempt_at > now` (hẹn timer của worker); không có thì `undefined`. */
  earliestNextAttemptAt(now: string): string | undefined;
  /** (222) `waitingSince` nhỏ nhất của các job `queued` chạy được tại `now`; không có thì `undefined`. */
  longestWaitingSince(now: string): string | undefined;
  /** Chỉ đọc (226): job `queued` chạy được tại `now` (cùng điều kiện với `longestWaitingSince`), và job `queued` còn hẹn giờ. */
  countQueued(now: string): { readonly ready: number; readonly later: number };
  /** Chỉ đọc (228): issue của các job mà `countQueued` tính là `ready`. */
  readyIssueIds(now: string): string[];
  counts(): JobCounts;
  /** Chỉ đọc (009): số job `failed` theo `lastError`; chỉ gồm mã có ít nhất một job. */
  failedCountsByReason(): Partial<Record<JobErrorCode, number>>;
  get(jobId: number): TranslationJob | undefined;
  /** Mọi job theo `id` (cho test, 009). */
  list(): TranslationJob[];
  getTranslation(contentId: string): ContentTranslation | undefined;
  /** Chỉ đọc (008, read model): mọi bản dịch hiện hành của một issue. */
  listTranslationsForIssue(issueId: string): ContentTranslation[];
  /**
   * Chỉ đọc theo lô (228): cỡ chữ (byte) của bản dịch hiện hành của các issue đã cho, và số bản dịch AI làm từ `since` (không tính mục không gọi engine).
   * Chia lô 500 id mỗi câu truy vấn.
   */
  translationFootprint(issueIds: readonly string[], since: string): { readonly bytes: number; readonly recent: number };
  /** Chỉ đọc (008): mọi job (kèm mục) của một issue, theo `id`. */
  listJobsForIssue(issueId: string): TranslationJob[];
  /** Chỉ đọc (008): bản dịch hiện hành của các `ContentId` đã cho (không có thì bỏ qua). */
  listTranslations(contentIds: readonly string[]): ContentTranslation[];
}
